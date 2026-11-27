import type { PrismaClient, Run as RunRow } from '../generated/client.ts'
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
}

export interface RunEventRepository {
  /** Atômico contra repetição pelo `id` do envelope; devolve `true` só se inseriu. */
  insertIgnoringDuplicate(event: NewRunEvent): Promise<boolean>
  listAfter(runId: string, seq: number): Promise<RunEventRecord[]>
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

export function createPrismaRunRepositories(
  prisma: PrismaClient,
): PrismaRunRepositories {
  return {
    runs: {
      async create(run) {
        return toRun(await prisma.run.create({ data: run }))
      },
      async update(id, patch) {
        const { status, ...rest } = patch
        return toRun(
          await prisma.run.update({
            where: { id },
            data: { ...rest, ...(status && { status: toPrismaEnum(status) }) },
          }),
        )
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
    },
  }
}
