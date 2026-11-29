import type { TaskRunRole } from '@capricorn/agents'

import type { Run as RunRow } from '../generated/client.ts'
import { Prisma } from '../generated/client.ts'
import { fromPrismaEnum, toPrismaEnum } from './enum-mapping.ts'

export type RunStatusName =
  'queued' | 'running' | 'completed' | 'failed' | 'cancelled'

export type RunRecord = {
  id: string
  companyId: string
  projectId: string
  agentId: string
  /** `null` = não é do chat: passo de plano (`taskId`) ou resposta no feed (`threadId`). */
  chatId: string | null
  taskId: string | null
  threadId: string | null
  /** Papel da execução na tarefa. */
  taskRole: TaskRunRole | null
  /** Squad do agente quando a mensagem foi mandada. */
  squadId: string | null
  status: RunStatusName
  error: string | null
  sessionId: string | null
  /** Texto final da execução (gravado no `run.finished`). */
  resultText: string | null
  costUsd: number
  inputTokens: number
  outputTokens: number
  createdAt: Date
  finishedAt: Date | null
}

export type NewRun = {
  id?: string
  companyId: string
  projectId: string
  agentId: string
  /** `null` nas execuções de tarefa e do feed. */
  chatId: string | null
  taskId?: string | null
  threadId?: string | null
  taskRole?: TaskRunRole | null
  /** Squad do agente na hora; sem ele, a execução fica sem squad. */
  squadId?: string | null
}

export type RunUpdate = Partial<
  Pick<
    RunRecord,
    | 'status'
    | 'error'
    | 'sessionId'
    | 'resultText'
    | 'costUsd'
    | 'inputTokens'
    | 'outputTokens'
    | 'finishedAt'
  >
>

export type RunEventRecord = {
  id: string
  runId: string
  seq: number
  type: string
  payload: unknown
  createdAt: Date
}

export type NewRunEvent = Omit<RunEventRecord, 'payload' | 'createdAt'> & {
  payload: Prisma.InputJsonValue
  createdAt?: Date
}

/**
 * O que a execução está fazendo agora: o `summary` da última ferramenta (`run.tool`) e quando
 * ela começou; antes da primeira ferramenta, `summary: null` e o início (`run.started`).
 */
export type RunActivity = { summary: string | null; at: Date }

export interface RunRepository {
  create(run: NewRun): Promise<RunRecord>
  update(id: string, patch: RunUpdate): Promise<RunRecord>
  findById(id: string): Promise<RunRecord | null>
  /**
   * Atômico: aplica `patch` só se o status atual está em `from` (update condicional). Devolve
   * `true` só para quem mudou a linha; entregas repetidas e concorrentes perdem.
   */
  transition(
    id: string,
    from: readonly RunStatusName[],
    patch: RunUpdate,
  ): Promise<boolean>
  /** Execuções do agente na fila ou rodando, da mais antiga para a mais nova. */
  listActiveByAgent(agentId: string): Promise<RunRecord[]>
}

export interface RunEventRepository {
  /** Atômico contra repetição pelo `id` do envelope; devolve `true` só se inseriu. */
  insertIgnoringDuplicate(event: NewRunEvent): Promise<boolean>
  listAfter(runId: string, seq: number): Promise<RunEventRecord[]>
  /**
   * Apaga os eventos do stream da execução (`seq >= 0`), menos o `keepId`; devolve quantos apagou.
   * As linhas de deduplicação fora do stream (`seq -1`, como o `agent.profile`) ficam.
   */
  deleteByRun(runId: string, keepId: string): Promise<number>
  /**
   * A atividade (`RunActivity`) de cada execução, numa consulta só. Execução sem `run.started`
   * nem `run.tool` no stream fica fora do mapa. O texto (`run.delta`) depois da ferramenta não
   * conta: vale a última ferramenta.
   */
  latestActivity(runIds: readonly string[]): Promise<Map<string, RunActivity>>
}

export type PrismaRunRepositories = {
  runs: RunRepository
  runEvents: RunEventRepository
}

export function toRun(row: RunRow): RunRecord {
  return {
    id: row.id,
    companyId: row.companyId,
    projectId: row.projectId,
    agentId: row.agentId,
    chatId: row.chatId,
    taskId: row.taskId,
    threadId: row.threadId,
    taskRole: row.taskRole as TaskRunRole | null,
    squadId: row.squadId,
    status: fromPrismaEnum(row.status),
    error: row.error,
    sessionId: row.sessionId,
    resultText: row.resultText,
    costUsd: row.costUsd.toNumber(),
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    createdAt: row.createdAt,
    finishedAt: row.finishedAt,
  }
}

function toRunData(patch: RunUpdate) {
  const { status, ...rest } = patch
  return { ...rest, ...(status && { status: toPrismaEnum(status) }) }
}

export function createPrismaRunRepositories(
  prisma: Prisma.TransactionClient,
): PrismaRunRepositories {
  return {
    runs: {
      async create(run) {
        return toRun(await prisma.run.create({ data: run }))
      },
      async update(id, patch) {
        return toRun(
          await prisma.run.update({ where: { id }, data: toRunData(patch) }),
        )
      },
      async transition(id, from, patch) {
        const { count } = await prisma.run.updateMany({
          where: { id, status: { in: from.map((s) => toPrismaEnum(s)) } },
          data: toRunData(patch),
        })
        return count === 1
      },
      async findById(id) {
        const row = await prisma.run.findUnique({ where: { id } })
        return row ? toRun(row) : null
      },
      async listActiveByAgent(agentId) {
        const rows = await prisma.run.findMany({
          where: { agentId, status: { in: ['QUEUED', 'RUNNING'] } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        })
        return rows.map(toRun)
      },
    },
    runEvents: {
      async insertIgnoringDuplicate(event) {
        const { count } = await prisma.runEvent.createMany({
          data: [event],
          skipDuplicates: true,
        })
        return count === 1
      },
      async listAfter(runId, seq) {
        return prisma.runEvent.findMany({
          where: { runId, seq: { gt: seq } },
          orderBy: { seq: 'asc' },
        })
      },
      async deleteByRun(runId, keepId) {
        const { count } = await prisma.runEvent.deleteMany({
          where: { runId, seq: { gte: 0 }, id: { not: keepId } },
        })
        return count
      },
      async latestActivity(runIds) {
        if (runIds.length === 0) return new Map()
        const rows = await prisma.$queryRaw<
          { runId: string; summary: string | null; at: Date }[]
        >`
          SELECT DISTINCT ON ("runId") "runId",
            CASE WHEN "type" = 'run.tool' THEN "payload"->>'summary' END AS "summary",
            "createdAt" AS "at"
          FROM "RunEvent"
          WHERE "runId" IN (${Prisma.join([...runIds])})
            AND "type" IN ('run.tool', 'run.started')
            AND "seq" >= 0
          ORDER BY "runId", "seq" DESC, "createdAt" DESC, "id" DESC`
        return new Map(
          rows.map(({ runId, summary, at }) => [runId, { summary, at }]),
        )
      },
    },
  }
}
