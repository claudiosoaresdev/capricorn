import type { Prisma, PrismaClient } from '../generated/client.ts'

export type RunnerRequestRecord = {
  id: string
  runnerId: string
  userId: string
  companyId: string
  /** `pick` | `inspect` | `link` (o comando ao runner é `folder.pick`, `folder.inspect`, `project.link`). */
  kind: string
  /**
   * `pending` | `done` | `failed` no banco. O vencido continua `pending`; quem lê compara com
   * `expiresAt` e mostra `expired`.
   */
  status: string
  payload: Prisma.JsonValue
  result: Prisma.JsonValue | null
  errorCode: string | null
  errorMessage: string | null
  createdAt: Date
  expiresAt: Date
  completedAt: Date | null
}

export type NewRunnerRequest = {
  id: string
  runnerId: string
  userId: string
  companyId: string
  kind: string
  payload: Prisma.InputJsonValue
  createdAt: Date
  expiresAt: Date
}

export type RunnerRequestOutcome =
  | { status: 'done'; result: Prisma.InputJsonValue }
  | { status: 'failed'; errorCode: string; errorMessage: string }

export interface RunnerRequestRepository {
  create(request: NewRunnerRequest): Promise<RunnerRequestRecord>
  findById(id: string): Promise<RunnerRequestRecord | null>
  /**
   * Conclui um pedido `pending` e ainda no prazo, só se for do `runnerId`. Devolve `true` quando
   * mudou a linha: pedido de outro runner, vencido ou já concluído não muda.
   */
  complete(
    id: string,
    runnerId: string,
    outcome: RunnerRequestOutcome,
    at: Date,
  ): Promise<boolean>
}

export type PrismaRunnerRequestRepositories = {
  runnerRequests: RunnerRequestRepository
}

export function createPrismaRunnerRequestRepositories(
  prisma: PrismaClient,
): PrismaRunnerRequestRepositories {
  return {
    runnerRequests: {
      async create(request) {
        return prisma.runnerRequest.create({ data: request })
      },
      async findById(id) {
        return prisma.runnerRequest.findUnique({ where: { id } })
      },
      async complete(id, runnerId, outcome, at) {
        const data: Prisma.RunnerRequestUpdateManyMutationInput =
          outcome.status === 'done'
            ? { status: 'done', result: outcome.result, completedAt: at }
            : {
                status: 'failed',
                errorCode: outcome.errorCode,
                errorMessage: outcome.errorMessage,
                completedAt: at,
              }
        const { count } = await prisma.runnerRequest.updateMany({
          where: { id, runnerId, status: 'pending', expiresAt: { gt: at } },
          data,
        })
        return count === 1
      },
    },
  }
}
