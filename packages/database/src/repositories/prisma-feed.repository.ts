import type { FeedPostType } from '@capricorn/agents'

import type {
  FeedMention as MentionRow,
  FeedPost as PostRow,
  FeedThread as ThreadRow,
  Prisma,
} from '../generated/client.ts'
import { fromPrismaEnum, toPrismaEnum } from './enum-mapping.ts'
import { type RunRecord, toRun } from './prisma-run.repository.ts'

export type FeedAuthorKindName = 'agent' | 'person' | 'system'

export type ThreadRecord = {
  id: string
  companyId: string
  projectId: string
  /** A tarefa da thread; `null` na Geral. */
  taskId: string | null
  /** Na Geral, o id do projeto; senão `null`. */
  generalOf: string | null
  createdAt: Date
}

export type PostRecord = {
  id: string
  threadId: string
  type: FeedPostType
  authorKind: FeedAuthorKindName
  authorAgentId: string | null
  authorUserId: string | null
  text: string
  targetSquadId: string | null
  approvalId: string | null
  runId: string | null
  /** Id do envelope do runner que gerou o post (contra reenvio). */
  eventId: string | null
  createdAt: Date
}

export type NewPost = {
  id?: string
  threadId: string
  type: FeedPostType
  authorKind: FeedAuthorKindName
  authorAgentId?: string | null
  authorUserId?: string | null
  text: string
  targetSquadId?: string | null
  approvalId?: string | null
  runId?: string | null
  eventId?: string | null
  createdAt?: Date
}

export type ThreadSummary = ThreadRecord & {
  postCount: number
  lastPost: PostRecord | null
}

export type MentionRecord = {
  id: string
  postId: string
  threadId: string
  projectId: string
  agentId: string
  /** A execução que levou a menção ao agente; `null` = pendente. */
  deliveredRunId: string | null
  createdAt: Date
}

export type NewMention = Omit<
  MentionRecord,
  'id' | 'deliveredRunId' | 'createdAt'
> & {
  id?: string
  createdAt?: Date
}

/**
 * Uma menção feita por pessoa que ainda não teve resposta: pendente (`run: null`, o agente está
 * ocupado ou esperando a vez) ou entregue a uma execução na fila ou rodando.
 */
export type OpenMention = {
  agentId: string
  run: { id: string; status: 'queued' | 'running' } | null
  createdAt: Date
}

/**
 * Uma resposta (`reply`) que terminou (concluída, falhou ou cancelada) e ainda não foi dada na
 * thread: nem o post do varredor (`eventId` `reply:{runId}` ou `reply-failed:{runId}`), nem uma
 * mensagem ou decisão do próprio agente com `feed_post` nessa execução.
 */
export type UnpostedReply = {
  run: RunRecord
  /** A execução levou a menção de um pedido de ajuda (`help_request`): a resposta é a decisão. */
  answersHelpRequest: boolean
}

export interface FeedRepository {
  /** A thread Geral do projeto; criada na primeira vez (uma só, mesmo com chamadas concorrentes). */
  findOrCreateGeneral(
    companyId: string,
    projectId: string,
  ): Promise<ThreadRecord>
  /** A thread da tarefa; se já existe, devolve a que existe. */
  createTaskThread(
    companyId: string,
    projectId: string,
    taskId: string,
  ): Promise<ThreadRecord>
  /** Threads do projeto com o total de posts e o último, da atividade mais recente para a mais antiga. */
  listThreads(projectId: string): Promise<ThreadSummary[]>
  findThread(id: string): Promise<ThreadRecord | null>
  /**
   * Posts em ordem de criação (data, depois id). Sem `after`, a última página (os `limit` mais
   * novos); com `after`, os `limit` primeiros depois dessa data (consulta a cada 5 s). Com
   * `afterId` também, o cursor é (data, id): os do mesmo milissegundo depois dele entram.
   */
  listPosts(
    threadId: string,
    page: { after?: Date; afterId?: string; limit: number },
  ): Promise<PostRecord[]>
  /** Grava o post; `null` = `eventId` repetido (reenvio do runner), nada gravado. */
  createPost(post: NewPost): Promise<PostRecord | null>
  /** Grava as menções; a mesma (post, agente) de novo é ignorada. */
  createMentions(rows: readonly NewMention[]): Promise<void>
  /** Menções ainda não entregues, da mais antiga para a mais nova. */
  listPendingMentions(): Promise<MentionRecord[]>
  /** Marca como entregues pela execução `runId` as que ainda estão pendentes; devolve quantas. */
  markMentionsDelivered(ids: readonly string[], runId: string): Promise<number>
  /**
   * As menções da thread feitas por pessoa ainda sem resposta (`OpenMention`), da mais antiga
   * para a mais nova, só as feitas a partir de `since` (uma menção esquecida não fica "vai
   * responder" para sempre). A entregue a uma execução que terminou sai (a resposta já vem no
   * post).
   */
  listOpenMentions(threadId: string, since: Date): Promise<OpenMention[]>
  /** As respostas (`reply`) com thread que terminaram e ainda não foram dadas (`UnpostedReply`), da mais antiga para a mais nova. */
  listUnpostedReplies(): Promise<UnpostedReply[]>
}

export type PrismaFeedRepository = { feed: FeedRepository }

function toPost(row: PostRow): PostRecord {
  return {
    ...row,
    type: fromPrismaEnum(row.type),
    authorKind: fromPrismaEnum(row.authorKind),
  }
}

const toThread = (row: ThreadRow): ThreadRecord => ({ ...row })
const toMention = (row: MentionRow): MentionRecord => ({ ...row })

export function createPrismaFeedRepository(
  prisma: Prisma.TransactionClient,
): PrismaFeedRepository {
  /**
   * Cria sem erro de único (`ON CONFLICT DO NOTHING`, que não aborta a transação em volta); se já
   * existia (corrida ou repetição), devolve a que existe.
   */
  async function createOnce(
    data: Prisma.FeedThreadCreateManyInput,
    where: Prisma.FeedThreadWhereUniqueInput,
  ): Promise<ThreadRecord> {
    const [created] = await prisma.feedThread.createManyAndReturn({
      data: [data],
      skipDuplicates: true,
    })
    return toThread(
      created ?? (await prisma.feedThread.findUniqueOrThrow({ where })),
    )
  }

  return {
    feed: {
      findOrCreateGeneral(companyId, projectId) {
        return createOnce(
          { companyId, projectId, generalOf: projectId },
          { generalOf: projectId },
        )
      },
      createTaskThread(companyId, projectId, taskId) {
        return createOnce({ companyId, projectId, taskId }, { taskId })
      },
      async listThreads(projectId) {
        const rows = await prisma.feedThread.findMany({
          where: { projectId },
          include: {
            _count: { select: { posts: true } },
            posts: {
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              take: 1,
            },
          },
        })
        const summaries = rows.map(({ _count, posts, ...thread }) => ({
          ...toThread(thread),
          postCount: _count.posts,
          lastPost: posts[0] ? toPost(posts[0]) : null,
        }))
        const activity = (t: ThreadSummary) =>
          (t.lastPost?.createdAt ?? t.createdAt).getTime()
        return summaries.sort((a, b) => activity(b) - activity(a))
      },
      async findThread(id) {
        const row = await prisma.feedThread.findUnique({ where: { id } })
        return row ? toThread(row) : null
      },
      async listPosts(threadId, { after, afterId, limit }) {
        if (after) {
          const rows = await prisma.feedPost.findMany({
            where: {
              threadId,
              OR: [
                { createdAt: { gt: after } },
                ...(afterId === undefined
                  ? []
                  : [{ createdAt: after, id: { gt: afterId } }]),
              ],
            },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: limit,
          })
          return rows.map(toPost)
        }
        const rows = await prisma.feedPost.findMany({
          where: { threadId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: limit,
        })
        return rows.reverse().map(toPost)
      },
      async createPost({ type, authorKind, ...post }) {
        const [row] = await prisma.feedPost.createManyAndReturn({
          data: [
            {
              ...post,
              type: toPrismaEnum(type),
              authorKind: toPrismaEnum(authorKind),
            },
          ],
          skipDuplicates: true,
        })
        return row ? toPost(row) : null
      },
      async createMentions(rows) {
        // post reenviado: a mesma menção (post, agente) não se repete
        await prisma.feedMention.createMany({
          data: [...rows],
          skipDuplicates: true,
        })
      },
      async listPendingMentions() {
        const rows = await prisma.feedMention.findMany({
          where: { deliveredRunId: null },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        })
        return rows.map(toMention)
      },
      async markMentionsDelivered(ids, runId) {
        const { count } = await prisma.feedMention.updateMany({
          where: { id: { in: [...ids] }, deliveredRunId: null },
          data: { deliveredRunId: runId },
        })
        return count
      },
      async listOpenMentions(threadId, since) {
        const rows = await prisma.$queryRaw<
          {
            agentId: string
            runId: string | null
            status: 'QUEUED' | 'RUNNING' | null
            createdAt: Date
          }[]
        >`
          SELECT m."agentId", r."id" AS "runId", r."status", m."createdAt"
          FROM "FeedMention" m
          JOIN "FeedPost" p ON p."id" = m."postId"
          LEFT JOIN "Run" r ON r."id" = m."deliveredRunId"
          WHERE m."threadId" = ${threadId}
            AND m."createdAt" >= ${since}
            AND p."authorKind" = 'PERSON'::"FeedAuthorKind"
            AND (m."deliveredRunId" IS NULL
              OR r."status" IN ('QUEUED'::"RunStatus", 'RUNNING'::"RunStatus"))
          ORDER BY m."createdAt", m."id"`
        return rows.map(({ agentId, runId, status, createdAt }) => ({
          agentId,
          run:
            runId === null
              ? null
              : { id: runId, status: fromPrismaEnum(status!) },
          createdAt,
        }))
      },
      async listUnpostedReplies() {
        const rows = await prisma.$queryRaw<{ id: string; help: boolean }[]>`
          SELECT r."id", EXISTS (
            SELECT 1 FROM "FeedMention" m JOIN "FeedPost" p ON p."id" = m."postId"
            WHERE m."deliveredRunId" = r."id" AND p."type" = 'HELP_REQUEST'::"FeedPostType"
          ) AS "help"
          FROM "Run" r
          WHERE r."taskRole" = 'reply'
            AND r."status" IN ('COMPLETED'::"RunStatus", 'FAILED'::"RunStatus", 'CANCELLED'::"RunStatus")
            AND r."threadId" IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM "FeedPost" p
              WHERE p."eventId" IN ('reply:' || r."id", 'reply-failed:' || r."id")
                OR (p."runId" = r."id" AND p."authorKind" = 'AGENT'::"FeedAuthorKind"
                    AND p."type" IN ('MESSAGE'::"FeedPostType", 'DECISION'::"FeedPostType"))
            )
          ORDER BY r."createdAt", r."id"`
        const runs = new Map(
          (
            await prisma.run.findMany({
              where: { id: { in: rows.map((row) => row.id) } },
            })
          ).map((row) => [row.id, toRun(row)]),
        )
        return rows.map((row) => ({
          run: runs.get(row.id)!,
          answersHelpRequest: row.help,
        }))
      },
    },
  }
}
