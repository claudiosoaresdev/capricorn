import { randomUUID } from 'node:crypto'

import { WebSocket } from 'ws'

import {
  cloudAckSchema,
  cloudCommandSchema,
  type RunnerEvent,
} from '@capricorn/agents'

import type {
  CloudLinkPort,
  CommandHandler,
  OutboxEventPayload,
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
  /**
   * Tempo aberta (depois do `runner.hello`) para a conexão contar como saudável e liberar um
   * novo refresh num 4401 futuro. Padrão: 10 s.
   */
  readonly healthyAfterMs?: number
}

const HEALTHY_AFTER_MS = 10_000

/** 1, 2, 4, 8, 16 e depois 30 s. */
export const backoffDelay = (attempt: number): number =>
  Math.min(30_000, 1000 * 2 ** attempt)

export const toWebSocketUrl = (apiUrl: string): string =>
  `${apiUrl.replace(/\/+$/, '').replace(/^http/, 'ws')}/runners/connect`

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
 *   `cloudAckSchema` (`{ id, type: 'ack', payload: { type: 'ack', id: <id do evento> } }`). A cada conexão: `runner.hello` primeiro
 *   (não fica no outbox) e depois o outbox em ordem.
 * - Comandos são validados pelo `cloudCommandSchema` (inválido → log e ignora). Cada um roda
 *   uma vez: repetido em andamento é ignorado; repetido já concluído só recebe `ack` de novo.
 *   O `ack` sai depois que o handler resolve (ou falha, com log). Acks não ficam no outbox:
 *   perdido o ack, a nuvem reenvia o comando e recebe o ack do id já concluído.
 * - Queda: reconecta com `backoffMs` (zera ao conectar). Token recusado (fechamento 4401 ou
 *   401 no handshake): renova o access e reconecta. Recusado de novo logo depois do refresh
 *   (antes de a conexão ficar `healthyAfterMs` aberta) ou refresh sem sessão → para, loga
 *   "Faça login de novo" e rejeita o `connect` (ou chama `onFatal`). Uma conexão que ficou
 *   aberta esse tempo libera um novo refresh no próximo 4401 (o access vence a cada 15 min).
 *   Escolhemos tempo, e não "primeira mensagem da nuvem", porque um runner parado pode
 *   passar horas sem receber nada.
 * - Refresh que falha sem ser falta de login (5xx, 429, rede): tenta de novo com backoff.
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
  private healthTimer: NodeJS.Timeout | undefined
  private attempt = 0
  private authRetried = false
  private stopped = false
  private first:
    { resolve: () => void; reject: (error: Error) => void } | undefined

  constructor(private readonly options: WsCloudLinkOptions) {
    this.url = toWebSocketUrl(options.apiUrl)
    this.logger = options.logger ?? consoleLogger
  }

  send(event: OutboxEventPayload): void {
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

  /**
   * Para desligar sem perder nada: espera os handlers em andamento (cujo `ack` sai ao
   * terminarem) e, enquanto conectado, que a nuvem confirme o outbox. Limitado a `timeoutMs`;
   * desconectado, não espera o outbox (não há como esvaziá-lo).
   */
  async drain(timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs
    while (
      (this.inFlight.size > 0 ||
        (this.live !== undefined && this.outbox.size > 0)) &&
      Date.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
  }

  async close(): Promise<void> {
    this.stopped = true
    clearTimeout(this.timer)
    clearTimeout(this.healthTimer)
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
    this.healthTimer = setTimeout(() => {
      this.authRetried = false
    }, this.options.healthyAfterMs ?? HEALTHY_AFTER_MS)
    this.logger.info('Conectado à nuvem.')
    this.first?.resolve()
    this.first = undefined
  }

  private async closed(authRejected: boolean): Promise<void> {
    this.live = undefined
    clearTimeout(this.healthTimer)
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
    const ack = cloudAckSchema.safeParse(data)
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
