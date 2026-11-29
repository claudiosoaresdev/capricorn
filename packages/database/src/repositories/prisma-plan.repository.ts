import type {
  PlanStatus,
  TaskKind,
  TaskOutcome,
  TaskRunRole,
  TaskStatus,
} from '@capricorn/agents'

import type {
  Plan as PlanRow,
  Prisma,
  Run as RunRow,
  Task as TaskRow,
} from '../generated/client.ts'
import { fromPrismaEnum, toPrismaEnum } from './enum-mapping.ts'
import { type RunRecord, toRun } from './prisma-run.repository.ts'
import { INTERACTIVE_TRANSACTION } from './transaction-options.ts'
import { isUniqueViolation } from './unique-violation.ts'

const PLAN_SLUG_UNIQUE = 'Plan_projectId_slug_key'
const ONE_DRAFT_PER_CHAT = 'Plan_one_draft_per_chat'

/** Planos que ainda andam ou podem voltar a andar (o varredor olha só estes). */
const ACTIVE_PLAN_STATUSES = [
  'running',
  'paused',
  'no_credit',
  'failed',
] as const

/** Já existe um plano com esse slug no projeto: gere outro (`slugForPlan`) e tente de novo. */
export class PlanSlugTakenError extends Error {
  constructor() {
    super('Já existe um plano com esse slug no projeto.')
    this.name = 'PlanSlugTakenError'
  }
}

/**
 * Outro rascunho do mesmo chat foi gravado ao mesmo tempo (dois `propose_plan` concorrentes):
 * nada fica gravado; o rascunho que venceu vale.
 */
export class PlanDraftConflictError extends Error {
  constructor() {
    super('Outro rascunho deste chat foi gravado ao mesmo tempo.')
    this.name = 'PlanDraftConflictError'
  }
}

/** Guarda do `updateTask`: compara e troca pelo status e/ou pela execução atual. */
export type TaskGuard = {
  status?: readonly TaskStatus[]
  /** A execução atual tem de ser esta (`null` = sem execução). */
  currentRunId?: string | null
}

/**
 * Ordem das tarefas de um plano: as do topo primeiro, por `n`; depois as subtarefas, agrupadas
 * pelo `n` da mãe e, dentro do grupo, pelo `n` delas.
 */
export function sortPlanTasks<
  T extends Pick<TaskRecord, 'id' | 'parentId' | 'n'>,
>(tasks: readonly T[]): T[] {
  const nById = new Map(tasks.map((t) => [t.id, t.n]))
  const key = (t: T) =>
    t.parentId === null ? [0, t.n, 0] : [1, nById.get(t.parentId)!, t.n]
  return [...tasks].sort((a, b) => {
    const [ka, kb] = [key(a), key(b)]
    return ka[0]! - kb[0]! || ka[1]! - kb[1]! || ka[2]! - kb[2]!
  })
}

export type PlanRecord = {
  id: string
  companyId: string
  projectId: string
  /** O chat da Capri em que o plano nasceu. */
  chatId: string
  proposedByRunId: string
  slug: string
  title: string
  summary: string
  status: PlanStatus
  estimateUsd: number
  estimateMinutes: number
  /** O dono do chat. */
  createdByUserId: string
  startedByUserId: string | null
  startedAt: Date | null
  finishedAt: Date | null
  cancelledByUserId: string | null
  createdAt: Date
}

export type NewPlan = {
  id?: string
  companyId: string
  projectId: string
  chatId: string
  proposedByRunId: string
  slug: string
  title: string
  summary: string
  estimateUsd: number
  estimateMinutes: number
  createdByUserId: string
  createdAt?: Date
}

export type PlanUpdate = Partial<
  Pick<
    PlanRecord,
    | 'status'
    | 'startedByUserId'
    | 'startedAt'
    | 'finishedAt'
    | 'cancelledByUserId'
  >
>

export type TaskRecord = {
  id: string
  planId: string
  /** Com `parentId`, é uma subtarefa dada pelo líder. */
  parentId: string | null
  n: number
  kind: TaskKind
  title: string
  acceptance: string
  detail: string
  squadId: string | null
  dependsOn: number[]
  status: TaskStatus
  leaderId: string | null
  assigneeId: string | null
  verifierId: string | null
  attempts: number
  reworks: number
  outcome: TaskOutcome | null
  outcomeNote: string | null
  reworkNote: string | null
  /** Papel a despachar quando a tarefa sair da pausa. */
  pendingRole: TaskRunRole | null
  /** Squad de um: o líder faz sozinho, sem revisão. */
  solo: boolean
  /** Na subtarefa: o `reworks` da mãe quando ela nasceu. */
  round: number
  pausedApprovalId: string | null
  failureReason: string | null
  currentRunId: string | null
  sessionId: string | null
  startedAt: Date | null
  finishedAt: Date | null
  createdAt: Date
}

/** Tarefa do topo do plano (de trabalho, Verificar ou Documentar). */
export type NewTask = {
  id?: string
  n: number
  kind: TaskKind
  title: string
  acceptance: string
  detail?: string
  squadId?: string | null
  dependsOn?: number[]
  createdAt?: Date
}

/** Subtarefa dada pelo líder: o squad e a rodada vêm da mãe, a numeração continua a dela. */
export type NewSubtask = {
  id?: string
  title: string
  detail: string
  assigneeId: string
  createdAt?: Date
}

export type TaskUpdate = Partial<
  Pick<
    TaskRecord,
    | 'detail'
    | 'squadId'
    | 'status'
    | 'leaderId'
    | 'assigneeId'
    | 'verifierId'
    | 'attempts'
    | 'reworks'
    | 'outcome'
    | 'outcomeNote'
    | 'reworkNote'
    | 'pendingRole'
    | 'solo'
    | 'round'
    | 'pausedApprovalId'
    | 'failureReason'
    | 'currentRunId'
    | 'sessionId'
    | 'startedAt'
    | 'finishedAt'
  >
>

export type TaskWithRun = TaskRecord & { currentRun: RunRecord | null }
export type PlanWithTasks = PlanRecord & { tasks: TaskWithRun[] }

/**
 * Um pedido expirado que segura um passo: a tarefa (ou subtarefa) está `paused_no_approval` com
 * ele em `pausedApprovalId`. `task` é a tarefa de cima (a da thread e do "Retomar").
 */
export type BlockingApproval = {
  approvalId: string
  planId: string
  projectId: string
  task: { id: string; n: number; title: string }
}

export interface PlanRepository {
  /**
   * Grava o rascunho (`awaiting_start`) com as tarefas e, na mesma transação, marca `replaced` o
   * rascunho anterior do mesmo chat. Slug já usado no projeto → `PlanSlugTakenError`; outro
   * rascunho do chat gravado ao mesmo tempo → `PlanDraftConflictError` (nos dois, nada fica).
   */
  createDraft(input: NewPlan & { tasks: NewTask[] }): Promise<PlanRecord>
  findById(id: string): Promise<PlanRecord | null>
  /**
   * Planos do projeto, do mais novo para o mais antigo, com as tarefas na ordem de `sortPlanTasks`
   * (e a execução atual de cada).
   */
  listByProject(projectId: string): Promise<PlanWithTasks[]>
  /** Planos em `running`, `paused`, `no_credit` ou `failed`, do mais antigo para o mais novo. */
  listActive(): Promise<PlanWithTasks[]>
  /** Atômico: aplica `patch` só se o status atual está em `from`; `true` só para quem mudou. */
  transitionPlan(
    id: string,
    from: readonly PlanStatus[],
    patch: PlanUpdate,
  ): Promise<boolean>
  /**
   * Aplica `patch` (campos `undefined` não mudam); com guarda, só se o status atual está em
   * `guard.status` e/ou a execução atual é `guard.currentRunId` (`false` = perdeu).
   */
  updateTask(id: string, patch: TaskUpdate, guard?: TaskGuard): Promise<boolean>
  /** Cria as subtarefas sob `parentId`, numeradas depois das que a mãe já tem (1..k na primeira vez). */
  createSubtasks(
    parentId: string,
    subtasks: readonly NewSubtask[],
  ): Promise<TaskRecord[]>
  /** Slugs de todos os planos do projeto (para `slugForPlan`). */
  listSlugs(projectId: string): Promise<string[]>
  /** A tarefa da execução (`Run.taskId`), atual ou não. */
  findTaskByRun(runId: string): Promise<TaskRecord | null>
  /** Quem entregou no plano: o `assigneeId` das subtarefas, sem repetir. */
  listAssigneeIds(planId: string): Promise<string[]>
  /** Soma do `costUsd` das execuções das tarefas de cada plano (plano sem execução: 0). */
  costByPlan(planIds: readonly string[]): Promise<Map<string, number>>
  /** Os pedidos expirados que seguram um passo de plano da empresa (ver `BlockingApproval`). */
  listBlockingApprovals(companyId: string): Promise<BlockingApproval[]>
  /**
   * "Cancelar plano": toda tarefa (e subtarefa) do plano ainda aberta vira `cancelled` (as
   * `done`, `failed` e `cancelled` ficam); devolve quantas mudaram.
   */
  cancelOpenTasks(planId: string): Promise<number>
  /** Tarefas "Sem líder" (`waiting_leader`) da empresa, por squad (squad sem nenhuma fica de fora). */
  countWaitingLeader(companyId: string): Promise<Map<string, number>>
}

export type PrismaPlanRepository = { plans: PlanRepository }

function toPlan(row: PlanRow): PlanRecord {
  return {
    id: row.id,
    companyId: row.companyId,
    projectId: row.projectId,
    chatId: row.chatId,
    proposedByRunId: row.proposedByRunId,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    status: fromPrismaEnum(row.status),
    estimateUsd: row.estimateUsd.toNumber(),
    estimateMinutes: row.estimateMinutes,
    createdByUserId: row.createdByUserId,
    startedByUserId: row.startedByUserId,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    cancelledByUserId: row.cancelledByUserId,
    createdAt: row.createdAt,
  }
}

function toTask(row: TaskRow): TaskRecord {
  return {
    id: row.id,
    planId: row.planId,
    parentId: row.parentId,
    n: row.n,
    kind: fromPrismaEnum(row.kind),
    title: row.title,
    acceptance: row.acceptance,
    detail: row.detail,
    squadId: row.squadId,
    dependsOn: row.dependsOn,
    status: fromPrismaEnum(row.status),
    leaderId: row.leaderId,
    assigneeId: row.assigneeId,
    verifierId: row.verifierId,
    attempts: row.attempts,
    reworks: row.reworks,
    outcome: row.outcome && fromPrismaEnum(row.outcome),
    outcomeNote: row.outcomeNote,
    reworkNote: row.reworkNote,
    pendingRole: row.pendingRole as TaskRunRole | null,
    solo: row.solo,
    round: row.round,
    pausedApprovalId: row.pausedApprovalId,
    failureReason: row.failureReason,
    currentRunId: row.currentRunId,
    sessionId: row.sessionId,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    createdAt: row.createdAt,
  }
}

function toPlanWithTasks(
  row: PlanRow & { tasks: (TaskRow & { currentRun: RunRow | null })[] },
): PlanWithTasks {
  const { tasks, ...plan } = row
  return {
    ...toPlan(plan),
    tasks: sortPlanTasks(tasks).map(({ currentRun, ...task }) => ({
      ...toTask(task),
      currentRun: currentRun && toRun(currentRun),
    })),
  }
}

function toTaskData(patch: TaskUpdate) {
  const { status, outcome, ...rest } = patch
  return {
    ...rest,
    ...(status && { status: toPrismaEnum(status) }),
    ...(outcome !== undefined && {
      outcome: outcome && toPrismaEnum(outcome),
    }),
  }
}

function toPlanData(patch: PlanUpdate) {
  const { status, ...rest } = patch
  return { ...rest, ...(status && { status: toPrismaEnum(status) }) }
}

const WITH_TASKS = {
  tasks: {
    include: { currentRun: true },
  },
} satisfies Prisma.PlanInclude

export function createPrismaPlanRepository(
  prisma: Prisma.TransactionClient,
): PrismaPlanRepository {
  return {
    plans: {
      async createDraft({ tasks, ...plan }) {
        try {
          // dentro de `transaction` vira um savepoint da transação em volta (Prisma 7)
          return await prisma.$transaction(async (tx) => {
            await tx.plan.updateMany({
              where: { chatId: plan.chatId, status: 'AWAITING_START' },
              data: { status: 'REPLACED' },
            })
            const row = await tx.plan.create({
              data: {
                ...plan,
                tasks: {
                  create: tasks.map((task) => ({
                    ...task,
                    kind: toPrismaEnum(task.kind),
                  })),
                },
              },
            })
            return toPlan(row)
          }, INTERACTIVE_TRANSACTION)
        } catch (error) {
          if (isUniqueViolation(error, PLAN_SLUG_UNIQUE)) {
            throw new PlanSlugTakenError()
          }
          if (isUniqueViolation(error, ONE_DRAFT_PER_CHAT)) {
            throw new PlanDraftConflictError()
          }
          throw error
        }
      },
      async findById(id) {
        const row = await prisma.plan.findUnique({ where: { id } })
        return row ? toPlan(row) : null
      },
      async listByProject(projectId) {
        const rows = await prisma.plan.findMany({
          where: { projectId },
          include: WITH_TASKS,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        })
        return rows.map(toPlanWithTasks)
      },
      async listActive() {
        const rows = await prisma.plan.findMany({
          where: {
            status: { in: ACTIVE_PLAN_STATUSES.map((s) => toPrismaEnum(s)) },
          },
          include: WITH_TASKS,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        })
        return rows.map(toPlanWithTasks)
      },
      async transitionPlan(id, from, patch) {
        const { count } = await prisma.plan.updateMany({
          where: { id, status: { in: from.map((s) => toPrismaEnum(s)) } },
          data: toPlanData(patch),
        })
        return count === 1
      },
      async updateTask(id, patch, guard = {}) {
        const { count } = await prisma.task.updateMany({
          where: {
            id,
            ...(guard.status && {
              status: { in: guard.status.map((s) => toPrismaEnum(s)) },
            }),
            ...(guard.currentRunId !== undefined && {
              currentRunId: guard.currentRunId,
            }),
          },
          data: toTaskData(patch),
        })
        return count === 1
      },
      async createSubtasks(parentId, subtasks) {
        return prisma.$transaction(async (tx) => {
          const parent = await tx.task.findUniqueOrThrow({
            where: { id: parentId },
            include: {
              subtasks: {
                select: { n: true },
                orderBy: { n: 'desc' },
                take: 1,
              },
            },
          })
          const start = parent.subtasks[0]?.n ?? 0
          const rows = await tx.task.createManyAndReturn({
            data: subtasks.map((subtask, i) => ({
              ...subtask,
              planId: parent.planId,
              parentId,
              n: start + i + 1,
              kind: 'SUBTASK' as const,
              acceptance: '',
              squadId: parent.squadId,
              round: parent.reworks,
            })),
          })
          return rows.sort((a, b) => a.n - b.n).map(toTask)
        }, INTERACTIVE_TRANSACTION)
      },
      async listSlugs(projectId) {
        const rows = await prisma.plan.findMany({
          where: { projectId },
          select: { slug: true },
          orderBy: { slug: 'asc' },
        })
        return rows.map((r) => r.slug)
      },
      async findTaskByRun(runId) {
        const row = await prisma.task.findFirst({
          where: { runs: { some: { id: runId } } },
        })
        return row ? toTask(row) : null
      },
      async listAssigneeIds(planId) {
        const rows = await prisma.task.findMany({
          where: { planId, parentId: { not: null }, assigneeId: { not: null } },
          select: { assigneeId: true },
          distinct: ['assigneeId'],
          orderBy: { assigneeId: 'asc' },
        })
        return rows.map((r) => r.assigneeId!)
      },
      async costByPlan(planIds) {
        const rows = await prisma.run.findMany({
          where: { task: { planId: { in: [...planIds] } } },
          select: { costUsd: true, task: { select: { planId: true } } },
        })
        // soma em decimal (sem erro de ponto flutuante) e só no fim vira número
        const sums = new Map<string, Prisma.Decimal>()
        for (const { costUsd, task } of rows) {
          const sum = sums.get(task!.planId)
          sums.set(task!.planId, sum ? sum.plus(costUsd) : costUsd)
        }
        return new Map(planIds.map((id) => [id, sums.get(id)?.toNumber() ?? 0]))
      },
      async listBlockingApprovals(companyId) {
        const rows = await prisma.task.findMany({
          where: {
            plan: { companyId },
            status: 'PAUSED_NO_APPROVAL',
            pausedApprovalId: { not: null },
          },
          include: {
            plan: { select: { projectId: true } },
            parent: { select: { id: true, n: true, title: true } },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        })
        return rows.map((row) => {
          const top = row.parent ?? row
          return {
            approvalId: row.pausedApprovalId!,
            planId: row.planId,
            projectId: row.plan.projectId,
            task: { id: top.id, n: top.n, title: top.title },
          }
        })
      },
      async cancelOpenTasks(planId) {
        const { count } = await prisma.task.updateMany({
          where: {
            planId,
            status: { notIn: ['DONE', 'FAILED', 'CANCELLED'] },
          },
          data: { status: 'CANCELLED' },
        })
        return count
      },
      async countWaitingLeader(companyId) {
        const rows = await prisma.task.groupBy({
          by: ['squadId'],
          where: {
            plan: { companyId },
            status: 'WAITING_LEADER',
            squadId: { not: null },
          },
          _count: { _all: true },
        })
        return new Map(rows.map((r) => [r.squadId!, r._count._all]))
      },
    },
  }
}
