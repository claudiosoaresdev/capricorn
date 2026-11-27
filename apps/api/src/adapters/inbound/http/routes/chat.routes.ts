import { PassThrough } from 'node:stream'

import type { FastifyRequest } from 'fastify'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import type { CancelRun } from '../../../../application/use-cases/cancel-run.use-case.js'
import type { ListChatMessages } from '../../../../application/use-cases/list-chat-messages.use-case.js'
import type { SendChatMessage } from '../../../../application/use-cases/send-chat-message.use-case.js'
import type {
  RunEventPayload,
  StreamRunEvents,
} from '../../../../application/use-cases/stream-run-events.use-case.js'
import { bearerSecurity, idParam, noContent } from './schemas.js'

const tags = ['chat']

/** Heartbeat do SSE: mantém a conexão viva atrás de proxies que cortam conexões quietas. */
export const SSE_HEARTBEAT_MS = 15_000

export const CHAT_TEXT_MAX_CHARS = 8000

const CHAT_ROUTE = '/companies/:companyId/projects/:projectId/agents/:agentId'

const chatParams = z.object({
  companyId: idParam,
  projectId: idParam,
  agentId: idParam,
})
const runParams = chatParams.extend({ runId: idParam })

const textField = z
  .string({ error: 'Escreva a mensagem.' })
  .trim()
  .min(1, { error: 'Escreva a mensagem.' })
  .max(CHAT_TEXT_MAX_CHARS, {
    error: `Use até ${CHAT_TEXT_MAX_CHARS} caracteres.`,
  })

const messageView = z.object({
  id: z.string(),
  role: z.enum(['person', 'agent']),
  text: z.string(),
  status: z.enum(['queued', 'delivered', 'done', 'failed']),
  runId: z.string().optional(),
  createdAt: z.string(),
})

/** Uma linha de evento no formato SSE; `data` é o payload do evento do runner. */
export function formatSseEvent(event: RunEventPayload): string {
  return `event: ${event.type}\nid: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`
}

const SSE_HEARTBEAT = ': ping\n\n'

export interface ChatRoutesOptions {
  readonly sendChatMessage: Pick<SendChatMessage, 'execute'>
  readonly listChatMessages: Pick<ListChatMessages, 'execute'>
  readonly cancelRun: Pick<CancelRun, 'execute'>
  readonly streamRunEvents: Pick<StreamRunEvents, 'execute'>
  /** Intervalo do `: ping` (padrão 15 s; menor nos testes). */
  readonly heartbeatMs?: number
}

/** Quem pede e onde: a pessoa logada e o chat dela com o agente da URL. */
function chatOf(
  request: FastifyRequest<{
    Params: { companyId: string; projectId: string; agentId: string }
  }>,
) {
  const { companyId, projectId, agentId } = request.params
  return {
    ability: request.ability,
    userId: request.auth.userId,
    companyId,
    projectId,
    agentId,
  }
}

/**
 * Chat direto com um agente (spec 9.1). Só quem lê o projeto, com projeto e agente da empresa
 * da URL; senão 404, igual a projeto inexistente. A execução roda no runner (o computador da
 * pessoa); a API grava, enfileira e repassa os eventos.
 */
export const chatRoutes: FastifyPluginAsyncZod<ChatRoutesOptions> = async (
  app,
  {
    sendChatMessage,
    listChatMessages,
    cancelRun,
    streamRunEvents,
    heartbeatMs = SSE_HEARTBEAT_MS,
  },
) => {
  app.post(
    `${CHAT_ROUTE}/messages`,
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Manda uma mensagem ao agente',
        description:
          'Grava a mensagem (`queued`) e a execução, e entrega ao runner do projeto; com o computador desligado, fica na fila até ele voltar. Projeto sem computador: 409 `project_without_runner`. Limite do mês da empresa ou do squad do agente em 100%: 402 `spending_limit_reached`, sem gravar nada.',
        params: chatParams,
        body: z.object({ text: textField }),
        response: {
          202: z.object({
            messageId: z.string(),
            runId: z.string(),
            runner: z.enum(['online', 'offline']),
          }),
          409: z
            .object({
              code: z.literal('project_without_runner'),
              message: z.string(),
            })
            .describe('Projeto sem computador (`project_without_runner`).'),
        },
      },
    },
    async (request, reply) => {
      const result = await sendChatMessage.execute({
        ...chatOf(request),
        text: request.body.text,
      })
      return reply.code(202).send(result)
    },
  )

  app.get(
    `${CHAT_ROUTE}/messages`,
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Mensagens do chat com o agente',
        description:
          'As últimas `limit` mensagens (da mais antiga para a mais nova) e o estado do computador do projeto.',
        params: chatParams,
        querystring: z.object({
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
        response: {
          200: z.object({
            messages: z.array(messageView),
            // `null`: projeto sem computador
            runner: z
              .object({
                online: z.boolean(),
                stoppedAgents: z.number().int(),
              })
              .nullable(),
          }),
        },
      },
    },
    async (request) => {
      const result = await listChatMessages.execute({
        ...chatOf(request),
        limit: request.query.limit,
      })
      return {
        messages: result.messages.map((message) => ({
          ...message,
          createdAt: message.createdAt.toISOString(),
        })),
        runner: result.runner,
      }
    },
  )

  app.get(
    `${CHAT_ROUTE}/runs/:runId/events`,
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Eventos da execução (SSE)',
        description:
          '`text/event-stream`: os eventos gravados com `seq > after` e depois os ao vivo, até o `run.finished`, quando a resposta fecha. Cada evento sai como `event: <type>`, `id: <seq>` e `data: <payload JSON>`; `: ping` a cada 15 s.',
        params: runParams,
        querystring: z.object({
          after: z.coerce.number().int().min(-1).default(-1),
        }),
        response: {
          // o corpo é um stream (não passa pelo serializer); o schema só documenta
          200: z.unknown().describe('Stream `text/event-stream`'),
        },
      },
    },
    async (request, reply) => {
      const stream = new PassThrough()
      let heartbeat: NodeJS.Timeout | undefined
      let ended = false
      // `let` (não `const`): o `close` pode chegar antes do `execute` devolver
      let stop: (() => void) | undefined = undefined
      let closed = false
      // ouvido antes do `execute`: o cliente pode sair enquanto ele assina e lê o banco
      reply.raw.once('close', () => {
        closed = true
        clearInterval(heartbeat)
        stop?.()
      })
      stop = await streamRunEvents.execute(
        {
          ...chatOf(request),
          runId: request.params.runId,
          after: request.query.after,
        },
        {
          send: (event) => stream.write(formatSseEvent(event)),
          end: () => {
            ended = true
            clearInterval(heartbeat)
            stream.end()
          },
        },
      )
      if (closed) {
        // saiu durante o `execute`: o `close` já passou sem o `stop`
        stop()
        stream.destroy()
        return reply.hijack()
      }
      if (!ended) {
        heartbeat = setInterval(() => stream.write(SSE_HEARTBEAT), heartbeatMs)
      }
      // `send` (não `hijack`): os hooks de resposta (CORS, helmet) seguem valendo
      return reply
        .header('content-type', 'text/event-stream')
        .header('cache-control', 'no-cache')
        .header('connection', 'keep-alive')
        .send(stream)
    },
  )

  app.post(
    `${CHAT_ROUTE}/runs/:runId/cancel`,
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Cancela a execução',
        description:
          'Pede ao runner que pare (`run.cancel`); o fim chega pelo SSE como `run.finished` `cancelled`. Execução já terminada: 202 sem fazer nada.',
        params: runParams,
        response: { 202: noContent },
      },
    },
    async (request, reply) => {
      await cancelRun.execute({
        ...chatOf(request),
        runId: request.params.runId,
      })
      return reply.code(202).send()
    },
  )
}
