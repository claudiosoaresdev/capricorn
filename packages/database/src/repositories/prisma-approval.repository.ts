import type { ApprovalStatus, ApprovalType } from '@capricorn/agents'

import type {
  ApprovalRequest as ApprovalRow,
  Prisma,
} from '../generated/client.ts'
import { fromPrismaEnum, toPrismaEnum } from './enum-mapping.ts'
import type { AgentRankName } from './prisma-agent.repository.ts'

export type ApprovalRecord = {
  id: string
  companyId: string
  projectId: string
  type: ApprovalType
  status: ApprovalStatus
  requestedByAgentId: string
  runId: string | null
  payload: unknown
  optional: boolean
  createdAt: Date
  expiresAt: Date
  decidedByUserId: string | null
  decidedAt: Date | null
  undoUntil: Date | null
  rejectReason: string | null
  executedAt: Date | null
  failureReason: string | null
  resultAgentId: string | null
}

/** Pedido novo: sempre nasce `pending`; `optional` vale `true` se não vier. */
export type NewApprovalRecord = {
  id?: string
  companyId: string
  projectId: string
  type: ApprovalType
  requestedByAgentId: string
  runId?: string | null
  payload: Prisma.InputJsonValue
  optional?: boolean
  createdAt?: Date
  expiresAt: Date
}

/**
 * O que uma transição pode gravar. `undoUntil: null` fecha a janela de desfazer; `payload`
 * troca o payload inteiro (ex.: o "Sempre para" marcado na aprovação de uma permissão).
 */
export type ApprovalPatch = Partial<
  Pick<
    ApprovalRecord,
    | 'status'
    | 'decidedByUserId'
    | 'decidedAt'
    | 'undoUntil'
    | 'rejectReason'
    | 'executedAt'
    | 'failureReason'
    | 'resultAgentId'
  >
> & { payload?: Prisma.InputJsonValue }

/** Condições extras da transição, além de o status estar em `from`. */
export type ApprovalTransitionGuard = {
  /** Só vale se a janela de desfazer já acabou (`undoUntil <= undoUntilBefore`). */
  undoUntilBefore?: Date
  /** Só vale se a janela de desfazer ainda está aberta (`undoUntil > undoUntilAfter`). */
  undoUntilAfter?: Date
  /**
   * Só vale se o runner ainda não foi avisado da decisão (`runnerNotifiedAt` nulo). Com o
   * `markRunnerNotified` condicional ao status, um Desfazer e um aviso da mesma recusa não
   * valem os dois: o primeiro a gravar vence.
   */
  runnerNotNotified?: boolean
  /** Só vale se foi essa pessoa quem decidiu. */
  decidedByUserId?: string
}

/** Pedido para a listagem do Sua vez, com quem pediu, o projeto e quem decidiu. */
export type ApprovalView = ApprovalRecord & {
  project: { id: string; name: string }
  requestedBy: {
    id: string
    name: string
    iconFace: number | null
    iconScheme: string | null
    rank: AgentRankName
    roleId: string | null
  }
  decidedBy: { userId: string; name: string } | null
}

export type ApprovalListFilter = {
  /** `null` = todos os projetos da empresa. */
  projectIds: readonly string[] | null
  /** Além dos pendentes, traz os que foram decididos (ou expiraram) a partir daqui. */
  decidedSince: Date
  /** Estes vêm sempre, decididos quando for (ex.: o expirado que segura um passo de plano). */
  alsoIds?: readonly string[]
}

export interface ApprovalRepository {
  create(record: NewApprovalRecord): Promise<ApprovalRecord>
  findById(id: string): Promise<ApprovalRecord | null>
  /** Pendentes primeiro; dentro de cada grupo, do mais novo para o mais antigo. */
  listForCompany(
    companyId: string,
    filter: ApprovalListFilter,
  ): Promise<ApprovalView[]>
  /**
   * Atômico: aplica `patch` só se o status atual está em `from` (e o `guard` vale). Devolve o pedido
   * já atualizado, ou `null` se outra transição chegou antes: a corrida tem um vencedor só.
   */
  transition(
    id: string,
    from: readonly ApprovalStatus[],
    patch: ApprovalPatch,
    guard?: ApprovalTransitionGuard,
  ): Promise<ApprovalRecord | null>
  /**
   * `pending` vencidos (`expiresAt <= now`), `approved` com a janela de desfazer encerrada e
   * pedidos de permissão já decididos contra (rejeitados fora do Desfazer, ou expirados) que o
   * runner ainda não foi avisado (`toNotify`).
   */
  listDue(now: Date): Promise<{
    expired: string[]
    toExecute: string[]
    toNotify: string[]
  }>
  /**
   * Marca o aviso ao runner, só se a decisão já não volta atrás: executado, recusado com o
   * Desfazer encerrado (`undoUntil <= at`) ou expirado. `false` se já estava marcado (só um aviso
   * por pedido) ou se a decisão ainda pode ser desfeita (ou já foi).
   */
  markRunnerNotified(id: string, at: Date): Promise<boolean>
  /**
   * A execução terminou: os pedidos de permissão dela ainda `pending` expiram agora (`expiresAt`
   * passa a ser `at`, o momento em que deixaram de valer) e saem da Sua vez; o runner não precisa
   * de aviso (já marcado). Decididos (inclusive dentro do Desfazer) e pedidos de outro tipo ficam
   * como estão. Devolve os ids expirados.
   */
  expirePendingOfRun(runId: string, at: Date): Promise<string[]>
}

export type PrismaApprovalRepositories = { approvals: ApprovalRepository }

function toRecord(row: ApprovalRow): ApprovalRecord {
  return {
    id: row.id,
    companyId: row.companyId,
    projectId: row.projectId,
    type: fromPrismaEnum(row.type),
    status: fromPrismaEnum(row.status),
    requestedByAgentId: row.requestedByAgentId,
    runId: row.runId,
    payload: row.payload,
    optional: row.optional,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    decidedByUserId: row.decidedByUserId,
    decidedAt: row.decidedAt,
    undoUntil: row.undoUntil,
    rejectReason: row.rejectReason,
    executedAt: row.executedAt,
    failureReason: row.failureReason,
    resultAgentId: row.resultAgentId,
  }
}

function toPatchData(patch: ApprovalPatch) {
  const { status, ...rest } = patch
  return { ...rest, ...(status && { status: toPrismaEnum(status) }) }
}

export function createPrismaApprovalRepositories(
  prisma: Prisma.TransactionClient,
): PrismaApprovalRepositories {
  return {
    approvals: {
      async create(record) {
        const row = await prisma.approvalRequest.create({
          data: { ...record, type: toPrismaEnum(record.type) },
        })
        return toRecord(row)
      },
      async findById(id) {
        const row = await prisma.approvalRequest.findUnique({ where: { id } })
        return row ? toRecord(row) : null
      },
      async listForCompany(
        companyId,
        { projectIds, decidedSince, alsoIds = [] },
      ) {
        const rows = await prisma.approvalRequest.findMany({
          where: {
            companyId,
            ...(projectIds && { projectId: { in: [...projectIds] } }),
            OR: [
              { status: 'PENDING' },
              // quem expirou não tem `decidedAt`: vale o momento em que venceu
              { decidedAt: { gte: decidedSince } },
              { decidedAt: null, expiresAt: { gte: decidedSince } },
              { id: { in: [...alsoIds] } },
            ],
          },
          orderBy: { createdAt: 'desc' },
          include: {
            project: { select: { id: true, name: true } },
            requestedBy: {
              select: {
                id: true,
                name: true,
                iconFace: true,
                iconScheme: true,
                rank: true,
                roleId: true,
              },
            },
          },
        })
        const deciderIds = [
          ...new Set(rows.flatMap((r) => r.decidedByUserId ?? [])),
        ]
        const users = await prisma.user.findMany({
          where: { id: { in: deciderIds } },
          select: { id: true, name: true },
        })
        const userNames = new Map(users.map((u) => [u.id, u.name]))
        const views = rows.map((row): ApprovalView => {
          const { requestedBy, project } = row
          return {
            ...toRecord(row),
            project,
            requestedBy: {
              ...requestedBy,
              rank: fromPrismaEnum(requestedBy.rank),
            },
            decidedBy: row.decidedByUserId
              ? {
                  userId: row.decidedByUserId,
                  name:
                    userNames.get(row.decidedByUserId) ?? row.decidedByUserId,
                }
              : null,
          }
        })
        return [
          ...views.filter((v) => v.status === 'pending'),
          ...views.filter((v) => v.status !== 'pending'),
        ]
      },
      async transition(id, from, patch, guard = {}) {
        const { count } = await prisma.approvalRequest.updateMany({
          where: {
            id,
            status: { in: from.map((s) => toPrismaEnum(s)) },
            ...(guard.undoUntilBefore && {
              undoUntil: { lte: guard.undoUntilBefore },
            }),
            ...(guard.undoUntilAfter && {
              undoUntil: { gt: guard.undoUntilAfter },
            }),
            ...(guard.runnerNotNotified && { runnerNotifiedAt: null }),
            ...(guard.decidedByUserId && {
              decidedByUserId: guard.decidedByUserId,
            }),
          },
          data: toPatchData(patch),
        })
        if (count === 0) return null
        const row = await prisma.approvalRequest.findUniqueOrThrow({
          where: { id },
        })
        return toRecord(row)
      },
      async listDue(now) {
        const [expired, toExecute, toNotify] = await Promise.all([
          prisma.approvalRequest.findMany({
            where: { status: 'PENDING', expiresAt: { lte: now } },
            select: { id: true },
            orderBy: { createdAt: 'asc' },
          }),
          prisma.approvalRequest.findMany({
            where: { status: 'APPROVED', undoUntil: { lte: now } },
            select: { id: true },
            orderBy: { createdAt: 'asc' },
          }),
          prisma.approvalRequest.findMany({
            where: {
              type: 'PERMISSION',
              runnerNotifiedAt: null,
              OR: [
                { status: 'REJECTED', undoUntil: { lte: now } },
                { status: 'EXPIRED' },
              ],
            },
            select: { id: true },
            orderBy: { createdAt: 'asc' },
          }),
        ])
        return {
          expired: expired.map((r) => r.id),
          toExecute: toExecute.map((r) => r.id),
          toNotify: toNotify.map((r) => r.id),
        }
      },
      async markRunnerNotified(id, at) {
        const { count } = await prisma.approvalRequest.updateMany({
          where: {
            id,
            runnerNotifiedAt: null,
            OR: [
              { status: 'EXECUTED' },
              { status: 'EXPIRED' },
              { status: 'REJECTED', undoUntil: { lte: at } },
            ],
          },
          data: { runnerNotifiedAt: at },
        })
        return count === 1
      },
      async expirePendingOfRun(runId, at) {
        const where = { runId, type: 'PERMISSION', status: 'PENDING' } as const
        const rows = await prisma.approvalRequest.findMany({
          where,
          select: { id: true },
          orderBy: { createdAt: 'asc' },
        })
        if (rows.length === 0) return []
        const ids = rows.map((r) => r.id)
        await prisma.approvalRequest.updateMany({
          where: { ...where, id: { in: ids } },
          data: { status: 'EXPIRED', expiresAt: at, runnerNotifiedAt: at },
        })
        return ids
      },
    },
  }
}
