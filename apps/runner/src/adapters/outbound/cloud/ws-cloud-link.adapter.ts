import { randomUUID } from 'node:crypto'

import { WebSocket } from 'ws'
import { z } from 'zod'

import { cloudCommandSchema, type RunnerEvent } from '@capricorn/agents'

import type {
  CloudLinkPort,
  CommandHandler,
  RunEventPayload,
} from '../../../application/ports/outbound/cloud-link.port.js'
import { consoleLogger, type Logger } from '../../logger.js'
import { LoginRequiredError } from './api-session.adapter.js'

/** Código de fechamento da API quando o access token é recusado. */
export const AUTH_REJECTED_CLOSE = 4401

type HelloPayload = Extract<RunnerEvent, { type: 'runner.hello' }>['payload']

export interface WsCloudLinkOptions {
  /** URL HTTP da API; vira `ws(s)://.../runners/connect`. */
  readonly apiUrl: string
  readonly session: {
    accessToken(): Promise<string>
    refresh(): Promise<string>
  }
  /** Dados do `runner.hello`, recalculados a cada conexão. */
  readonly hello: () => Promise<Omit<HelloPayload, 'type'>>
  readonly logger?: Logger
  /** Espera antes da tentativa `attempt` (0, 1, 2…). Padrão: `backoffDelay`. */
  readonly backoffMs?: (attempt: number) => number
  /** A ligação desistiu depois de conectada (precisa de login novo). */
  readonly onFatal?: (error: Error) => void
  /** Quantos ids de comandos concluídos lembrar para não rodar repetidos. Padrão: 1000. */
  readonly dedupeSize?: number
}

/** 1, 2, 4, 8, 16 e depois 30 s. */
export const backoffDelay = (attempt: number): number =>
  Math.min(30_000, 1000 * 2 ** attempt)

export const toWebSocketUrl = (apiUrl: string): string =>
  `${apiUrl.replace(/\/+$/, '').replace(/^http/, 'ws')}/runners/connect`

const ackSchema = z.object({
  type: z.literal('ack'),
  payload: z.object({ type: z.literal('ack'), id: z.string() }),
})

const envelope = <T extends { type: string }>(payload: T) => ({
  id: randomUUID(),
  type: payload.type,
  payload,
})

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

/**
 * Ligação com a nuvem por WebSocket (`Authorization: Bearer <access>`).
 *
 * - Cada `send` cria um envelope com `id` novo e o guarda no outbox até a nuvem mandar
 *   `{ type: 'ack', payload: { type: 'ack', id } }`. A cada conexão: `runner.hello` primeiro
 *   (não fica no outbox) e depois o outbox em ordem.
 * - Comandos são validados pelo `cloudCommandSchema` (inválido → log e ignora). Cada um roda
 *   uma vez: repetido em andamento é ignorado; repetido já concluído só recebe `ack` de novo.
 *   O `ack` sai depois que o handler resolve (ou falha, com log). Acks não ficam no outbox:
 *   perdido o ack, a nuvem reenvia o comando e recebe o ack do id já concluído.
 * - Queda: reconecta com `backoffMs` (zera ao conectar). Token recusado (fechamento 4401 ou
 *   401 no handshake): renova o access uma vez e reconecta; recusado de novo ou refresh sem
 *   sessão → para, loga "Faça login de novo" e rejeita o `connect` (ou chama `onFatal`).
 */
export class WsCloudLink implements CloudLinkPort {
  private readonly url: string
  private readonly logger: Logger
  private readonly outbox = new Map<string, string>()
  private readonly completed = new Set<string>()
  private readonly inFlight = new Set<string>()
  private handler: CommandHandler = () => Promise.resolve()
  private socket: WebSocket | undefined
  private live: WebSocket | undefined
  private timer: NodeJS.Timeout | undefined
  private attempt = 0
  private authRetried = false
  private stopped = false
  private first:
    { resolve: () => void; reject: (error: Error) => void } | undefined

  constructor(private readonly options: WsCloudLinkOptions) {
    this.url = toWebSocketUrl(options.apiUrl)
    this.logger = options.logger ?? consoleLogger
  }

  send(event: RunEventPayload): void {
    const message = envelope(event)
    const raw = JSON.stringify(message)
    this.outbox.set(message.id, raw)
    this.live?.send(raw)
  }

  onCommand(handler: CommandHandler): void {
    this.handler = handler
  }

  connect(): Promise<void> {
    this.stopped = false
    return new Promise((resolve, reject) => {
      this.first = { resolve, reject }
      void this.open()
    })
  }

  async close(): Promise<void> {
    this.stopped = true
    clearTimeout(this.timer)
    const socket = this.socket
    if (socket === undefined || socket.readyState === WebSocket.CLOSED) return
    await new Promise<void>((resolve) => {
      socket.once('close', () => resolve())
      socket.close(1000)
    })
  }

  private async open(): Promise<void> {
    let token: string
    try {
      token = await this.options.session.accessToken()
    } catch (error) {
      this.retryOrStop(error)
      return
    }
    if (this.stopped) return
    const socket = new WebSocket(this.url, {
      headers: { authorization: `Bearer ${token}` },
    })
    this.socket = socket
    let handshakeError: Error | undefined
    socket.on('open', () => void this.greet(socket))
    socket.on('message', (data) => this.receive(String(data)))
    socket.on('error', (error) => (handshakeError = error))
    socket.on(
      'close',
      (code) =>
        void this.closed(
          code === AUTH_REJECTED_CLOSE ||
            /Unexpected server response: 401/.test(
              handshakeError?.message ?? '',
            ),
        ),
    )
  }

  private async greet(socket: WebSocket): Promise<void> {
    this.attempt = 0
    let hello: Omit<HelloPayload, 'type'>
    try {
      hello = await this.options.hello()
    } catch (error) {
      this.logger.error(`Falha ao montar o runner.hello: ${messageOf(error)}`)
      socket.close(1011)
      return
    }
    socket.send(JSON.stringify(envelope({ type: 'runner.hello', ...hello })))
    for (const raw of this.outbox.values()) socket.send(raw)
    this.live = socket
    this.logger.info('Conectado à nuvem.')
    this.first?.resolve()
    this.first = undefined
  }

  private async closed(authRejected: boolean): Promise<void> {
    this.live = undefined
    if (this.stopped) return
    if (!authRejected) {
      this.authRetried = false
      this.logger.warn('Conexão com a nuvem caiu; tentando de novo.')
      this.schedule()
      return
    }
    if (this.authRetried) {
      this.stop(new LoginRequiredError())
      return
    }
    try {
      await this.options.session.refresh()
    } catch (error) {
      this.retryOrStop(error)
      return
    }
    this.authRetried = true
    void this.open()
  }

  private retryOrStop(error: unknown): void {
    if (error instanceof LoginRequiredError) {
      this.stop(error)
      return
    }
    this.logger.warn(
      `Sem conexão com a API (${messageOf(error)}); tentando de novo.`,
    )
    this.schedule()
  }

  private schedule(): void {
    const delay = (this.options.backoffMs ?? backoffDelay)(this.attempt++)
    this.timer = setTimeout(() => void this.open(), delay)
  }

  private stop(error: Error): void {
    this.stopped = true
    this.logger.error(error.message)
    if (this.first) {
      this.first.reject(error)
      this.first = undefined
    } else {
      this.options.onFatal?.(error)
    }
  }

  private receive(raw: string): void {
    let data: unknown
    try {
      data = JSON.parse(raw)
    } catch {
      this.logger.warn('Mensagem da nuvem ignorada: não é JSON.')
      return
    }
    const ack = ackSchema.safeParse(data)
    if (ack.success) {
      this.outbox.delete(ack.data.payload.id)
      return
    }
    const parsed = cloudCommandSchema.safeParse(data)
    if (!parsed.success) {
      this.logger.warn('Mensagem da nuvem ignorada: comando inválido.')
      return
    }
    const command = parsed.data
    if (this.completed.has(command.id)) {
      this.ack(command.id)
      return
    }
    if (this.inFlight.has(command.id)) return
    this.inFlight.add(command.id)
    void this.handler(command)
      .catch((error: unknown) =>
        this.logger.error(
          `Falha ao tratar o comando ${command.type}: ${messageOf(error)}`,
        ),
      )
      .then(() => {
        this.inFlight.delete(command.id)
        this.remember(command.id)
        this.ack(command.id)
      })
  }

  private remember(id: string): void {
    this.completed.add(id)
    if (this.completed.size > (this.options.dedupeSize ?? 1000)) {
      this.completed.delete(this.completed.values().next().value as string)
    }
  }

  private ack(id: string): void {
    this.live?.send(JSON.stringify(envelope({ type: 'ack', id })))
  }
}
