import { randomUUID } from 'node:crypto'

import type { FastifyPluginAsync } from 'fastify'
import type { WebSocket } from 'ws'

import { type CloudAck, runnerEventSchema } from '@capricorn/agents'
import {
  type AuthenticateAccessToken,
  AuthError,
  type SessionRepository,
} from '@capricorn/auth'

import type { RunHub } from '../../../application/services/run-hub.js'
import type { RecordRunnerEvent } from '../../../application/use-cases/record-runner-event.use-case.js'
import type { RegisterRunner } from '../../../application/use-cases/register-runner.use-case.js'
import { bearerTokenOf } from '../http/plugins/authenticate.js'

/** Token ausente/recusado ou sessão que não é DESKTOP: o runner tenta um refresh e, se não der, pede login. */
export const AUTH_REJECTED_CLOSE = 4401
/** Autenticado, mas sem empresa para ligar o runner. */
export const FORBIDDEN_CLOSE = 4403
/** Erro nosso (banco, etc.): o runner reconecta e reenvia o que não teve `ack`. */
export const INTERNAL_ERROR_CLOSE = 1011

const DESKTOP_REQUIRED = 'Entre pelo computador para ligar o runner.'

export interface RunnerGatewayOptions {
  readonly authenticateAccessToken: Pick<AuthenticateAccessToken, 'execute'>
  readonly sessions: Pick<SessionRepository, 'findById'>
  readonly registerRunner: Pick<
    RegisterRunner,
    'execute' | 'pendingCommands' | 'disconnect'
  >
  readonly recordRunnerEvent: Pick<RecordRunnerEvent, 'execute'>
  readonly hub: Pick<RunHub, 'attach'>
}

interface Caller {
  readonly userId: string
  readonly sessionId: string
  readonly deviceName: string
}

class CloseError extends Error {
  constructor(
    readonly code: number,
    reason: string,
  ) {
    super(reason)
  }
}

/**
 * `GET /runners/connect` (WebSocket): a ligação de saída do runner com a nuvem (spec 5.2).
 *
 * - Autentica o `Authorization: Bearer` e exige sessão DESKTOP; senão fecha com 4401.
 * - Mensagens tratadas uma de cada vez, na ordem: primeiro o `runner.hello` (grava o runner,
 *   liga os projetos, puxa para ele os comandos pendentes desses projetos, registra no
 *   `RunHub` e só então reenvia os comandos sem `ack`), depois os eventos.
 * - Cada evento `run.*` recebe `ack` (`cloudAckSchema`) depois de gravado, inclusive repetido ou
 *   ignorado; o `ack` do runner confirma o comando. Evento antes do hello não tem `ack`: volta na
 *   reconexão. Falha ao gravar fecha com 1011, sem `ack`, e o runner reenvia ao reconectar.
 * - Comandos pendentes só são reenviados no hello (reconexão), nunca por tempo: o runner só
 *   confirma um `chat.message` depois do `run.finished`.
 */
export const runnerGateway: FastifyPluginAsync<RunnerGatewayOptions> = async (
  app,
  options,
) => {
  app.get(
    '/runners/connect',
    { websocket: true, schema: { hide: true } },
    (socket, request) => {
      const log = request.log
      let caller: Caller | undefined
      let runnerId: string | undefined
      let detach: (() => void) | undefined

      const close = (error: unknown) => {
        if (error instanceof CloseError) {
          socket.close(error.code, error.message)
          return
        }
        log.error({ err: error }, 'falha no gateway dos runners')
        socket.close(INTERNAL_ERROR_CLOSE)
      }

      const authenticate = async (): Promise<void> => {
        const accessToken = bearerTokenOf(request)
        try {
          if (accessToken === null) {
            throw new AuthError('invalid_token', 'Entre para ligar o runner.')
          }
          const auth = await options.authenticateAccessToken.execute({
            accessToken,
          })
          const session = await options.sessions.findById(auth.sessionId)
          if (session?.deviceKind !== 'desktop') {
            throw new CloseError(AUTH_REJECTED_CLOSE, DESKTOP_REQUIRED)
          }
          caller = { ...auth, deviceName: session.deviceName }
        } catch (error) {
          throw error instanceof AuthError
            ? new CloseError(AUTH_REJECTED_CLOSE, error.message)
            : error
        }
      }

      const hello = async (
        who: Caller,
        payload: Parameters<RegisterRunner['execute']>[0]['hello'],
      ): Promise<void> => {
        let registered: Awaited<ReturnType<RegisterRunner['execute']>>
        try {
          registered = await options.registerRunner.execute({
            ...who,
            hello: payload,
          })
        } catch (error) {
          // o RegisterRunner só recusa (AuthError) pessoa sem empresa
          throw error instanceof AuthError
            ? new CloseError(FORBIDDEN_CLOSE, error.message)
            : error
        }
        runnerId = registered.runnerId
        if (socket.readyState !== socket.OPEN) {
          // caiu enquanto registrava: o `close` já passou sem o runnerId
          await options.registerRunner.disconnect(runnerId)
          return
        }
        detach?.()
        detach = options.hub.attach(runnerId, {
          send: (command) => socket.send(JSON.stringify(command)),
        })
        // pendentes lidos depois do attach: o que for enfileirado antes dele está aqui, o que
        // vier depois vai direto pelo RunHub (o runner descarta repetido pelo id)
        for (const command of await options.registerRunner.pendingCommands(
          runnerId,
        )) {
          socket.send(JSON.stringify(command))
        }
      }

      const handle = async (raw: string): Promise<void> => {
        if (caller === undefined) return
        const parsed = runnerEventSchema.safeParse(parseJson(raw))
        if (!parsed.success) {
          log.warn('mensagem do runner ignorada: fora do protocolo')
          return
        }
        const event = parsed.data
        if (event.type === 'runner.hello') {
          await hello(caller, event.payload)
          return
        }
        if (runnerId === undefined) {
          log.warn({ type: event.type }, 'evento antes do runner.hello')
          return
        }
        const outcome = await options.recordRunnerEvent.execute(runnerId, event)
        if (outcome === 'ignored') {
          log.info({ runnerId, type: event.type }, 'evento do runner ignorado')
        }
        if (event.type !== 'ack') sendAck(socket, event.id)
      }

      // uma mensagem por vez, na ordem de chegada; a autenticação vem antes de todas
      let queue = authenticate().catch(close)
      socket.on('message', (data) => {
        queue = queue.then(() => handle(String(data))).catch(close)
      })
      socket.on('close', () => {
        detach?.()
        if (runnerId !== undefined) {
          options.registerRunner
            .disconnect(runnerId)
            .catch((error: unknown) =>
              log.error({ err: error }, 'falha ao marcar o runner como visto'),
            )
        }
      })
    },
  )
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

function sendAck(socket: WebSocket, eventId: string): void {
  const ack: CloudAck = {
    id: randomUUID(),
    type: 'ack',
    payload: { type: 'ack', id: eventId },
  }
  socket.send(JSON.stringify(ack))
}
