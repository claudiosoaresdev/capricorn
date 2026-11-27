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
  chatId: string
  /** Squad do agente quando a mensagem foi mandada. */
  squadId: string | null
  status: RunStatusName
  error: string | null
  sessionId: string | null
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
  chatId: string
  /** Squad do agente na hora; sem ele, a execução fica sem squad. */
  squadId?: string | null
}

export type RunUpdate = Partial<
  Pick<
    RunRecord,
    | 'status'
    | 'error'
    | 'sessionId'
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
}

export type PrismaRunRepositories = {
  runs: RunRepository
  runEvents: RunEventRepository
}

function toRun(row: RunRow): RunRecord {
  return {
    id: row.id,
    companyId: row.companyId,
    projectId: row.projectId,
    agentId: row.agentId,
    chatId: row.chatId,
    squadId: row.squadId,
    status: fromPrismaEnum(row.status),
    error: row.error,
    sessionId: row.sessionId,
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
    },
  }
}
