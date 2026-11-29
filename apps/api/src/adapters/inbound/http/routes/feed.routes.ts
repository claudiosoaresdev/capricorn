import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { FEED_POST_TYPES, TASK_STATUSES } from '@capricorn/agents'
import { RANKS } from '@capricorn/authz'

import type { ListFeedPosts } from '../../../../application/use-cases/list-feed-posts.use-case.js'
import type { ListFeedThreads } from '../../../../application/use-cases/list-feed-threads.use-case.js'
import type { ListMentionables } from '../../../../application/use-cases/list-mentionables.use-case.js'
import type { PostToFeed } from '../../../../application/use-cases/post-to-feed.use-case.js'
import { bearerSecurity, idParam } from './schemas.js'

const tags = ['feed']

/** O mesmo limite do `feed_post` dos agentes. */
export const FEED_TEXT_MAX_CHARS = 4000

const textField = z
  .string({ error: 'Escreva a mensagem.' })
  .trim()
  .min(1, { error: 'Escreva a mensagem.' })
  .max(FEED_TEXT_MAX_CHARS, {
    error: `Use até ${FEED_TEXT_MAX_CHARS} caracteres.`,
  })

const agentMini = z.object({
  id: z.string(),
  name: z.string(),
  rank: z.enum(RANKS as [string, ...string[]]),
  iconFace: z.number().int(),
  iconScheme: z.enum(['a', 'b']),
})

const respondingView = z.object({
  agentId: z.string(),
  agentName: z
    .string()
    .describe('O nome do agente; "Agente" se ele saiu da empresa.'),
  state: z
    .enum(['waiting', 'queued', 'working'])
    .describe(
      '`waiting`: a menção ainda não foi entregue (o agente está ocupado em outra coisa ou esperando a vez); `queued`: a resposta está na fila; `working`: respondendo.',
    ),
  summary: z
    .string()
    .nullable()
    .describe(
      'Respondendo: a última ferramenta (ex.: "Lendo app/page.tsx"); `null` nos outros estados ou antes da primeira ferramenta.',
    ),
})

const postView = z.object({
  id: z.string(),
  type: z.enum(FEED_POST_TYPES),
  author: z
    .discriminatedUnion('kind', [
      z.object({
        kind: z.literal('agent'),
        agent: agentMini
          .nullable()
          .describe('`null`: o agente saiu da empresa.'),
      }),
      z.object({
        kind: z.literal('person'),
        userId: z
          .string()
          .nullable()
          .describe('Quem postou; `null` se o post não guardou.'),
        name: z.string(),
      }),
      z.object({ kind: z.literal('system') }),
    ])
    .describe('Quem escreveu.'),
  text: z.string(),
  targetSquad: z
    .object({ id: z.string(), name: z.string() })
    .nullable()
    .describe('O squad do pedido de ajuda (`help_request`).'),
  approvalId: z
    .string()
    .nullable()
    .describe('O pedido do Sua vez de um post `approval`.'),
  createdAt: z.string(),
})

const threadView = z.object({
  id: z.string(),
  kind: z.enum(['general', 'task']),
  task: z
    .object({
      n: z.number().int(),
      title: z.string(),
      status: z.enum(TASK_STATUSES),
      planTitle: z.string(),
    })
    .nullable()
    .describe('A tarefa da thread; `null` na Geral.'),
  postCount: z.number().int(),
  lastPost: z
    .object({ by: z.string(), text: z.string(), at: z.string() })
    .nullable(),
})

const mentionable = z.object({
  agentId: z.string(),
  name: z.string(),
  squadName: z.string().nullable().describe('`null` para a Capri.'),
  status: z
    .enum(['working', 'waiting', 'idle'])
    .describe(
      '`working`: na fila ou rodando; `waiting`: com tarefa aberta, nada rodando; `idle`: nada a fazer.',
    ),
})

const projectParams = z.object({ companyId: idParam, projectId: idParam })
const threadParams = projectParams.extend({ threadId: idParam })

const NOT_FOUND = '404 `not_found` (projeto fora do alcance)'
const THREAD_NOT_FOUND =
  '404 `not_found` (projeto fora do alcance, ou thread de outro projeto)'

export interface FeedRoutesOptions {
  readonly listFeedThreads: Pick<ListFeedThreads, 'execute'>
  readonly listFeedPosts: Pick<ListFeedPosts, 'execute'>
  readonly postToFeed: Pick<PostToFeed, 'execute'>
  readonly listMentionables: Pick<ListMentionables, 'execute'>
}

/**
 * O feed do projeto: threads (a Geral e uma por tarefa), posts, escrever com `@` e a lista do @.
 * Quem lê o projeto lê e escreve; a menção de uma pessoa vira resposta do agente no próximo turno.
 */
export const feedRoutes: FastifyPluginAsyncZod<FeedRoutesOptions> = async (
  app,
  { listFeedThreads, listFeedPosts, postToFeed, listMentionables },
) => {
  const person = (request: {
    person: { userId: string }
    ability: Parameters<ListFeedThreads['execute']>[0]['ability']
  }) => ({ ability: request.ability, userId: request.person.userId })

  app.get(
    '/companies/:companyId/projects/:projectId/feed/threads',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'As threads do feed: a Geral primeiro, depois as das tarefas pela atividade',
        description: `Erros: ${NOT_FOUND}.`,
        params: projectParams,
        response: { 200: z.object({ threads: z.array(threadView) }) },
      },
    },
    async (request) =>
      listFeedThreads.execute({ ...person(request), ...request.params }),
  )

  app.get(
    '/companies/:companyId/projects/:projectId/feed/threads/:threadId/posts',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Os posts da thread, mais antigos primeiro (até 50; com `after` e `afterId`, os seguintes)',
        description: `Erros: ${THREAD_NOT_FOUND}, 422 \`invalid_request\` (\`after\` não é uma data ISO).`,
        params: threadParams,
        querystring: z.object({
          after: z.iso
            .datetime({ offset: true })
            .optional()
            .describe('Só os posts depois desta data (ISO).'),
          afterId: idParam
            .optional()
            .describe(
              'Com `after`: o id do último post visto (cursor data + id, sem pular posts do mesmo milissegundo).',
            ),
        }),
        response: {
          200: z.object({
            posts: z.array(postView),
            responding: z
              .array(respondingView)
              .describe(
                'Os agentes que uma pessoa mencionou nesta thread e ainda não responderam (um por agente, na ordem da primeira menção). Sai quando a resposta termina. Vem em toda consulta, com ou sem `after`.',
              ),
          }),
        },
      },
    },
    async (request) =>
      listFeedPosts.execute({
        ...person(request),
        ...request.params,
        after:
          request.query.after === undefined
            ? undefined
            : new Date(request.query.after),
        afterId: request.query.afterId,
      }),
  )

  app.post(
    '/companies/:companyId/projects/:projectId/feed/threads/:threadId/posts',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Escreve na thread; cada @agente da lista vira uma mensagem para ele',
        description: `Erros: ${THREAD_NOT_FOUND}, 422 \`invalid_request\` (texto vazio ou acima de ${FEED_TEXT_MAX_CHARS} caracteres).`,
        params: threadParams,
        body: z.object({ text: textField }),
        response: {
          201: z.object({
            post: postView,
            mentioned: z
              .array(z.object({ agentId: z.string(), name: z.string() }))
              .describe('Os agentes mencionados, na ordem do texto.'),
          }),
        },
      },
    },
    async (request, reply) => {
      const result = await postToFeed.execute({
        ...person(request),
        ...request.params,
        text: request.body.text,
      })
      return reply.code(201).send(result)
    },
  )

  app.get(
    '/companies/:companyId/projects/:projectId/feed/mentionables',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'A lista do @: a Capri e os agentes com tarefa nos planos do projeto',
        description: `Erros: ${NOT_FOUND}.`,
        params: projectParams,
        response: { 200: z.object({ agents: z.array(mentionable) }) },
      },
    },
    async (request) =>
      listMentionables.execute({ ...person(request), ...request.params }),
  )
}
