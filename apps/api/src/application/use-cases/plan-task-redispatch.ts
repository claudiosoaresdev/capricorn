import type { PlanStatus, TaskRunRole, TaskStatus } from '@capricorn/agents'
import type { AuditLog } from '@capricorn/auth'
import type {
  FeedRepository,
  PlanRepository,
  PlanWithTasks,
  TaskUpdate,
  TaskWithRun,
} from '@capricorn/database'

import { ConflictError } from '../errors.js'
import type { ErrorLogPort } from '../ports/outbound/error-log.port.js'
import {
  assertCanSpend,
  type SpendingGateDeps,
} from '../services/spending-gate.js'
import {
  AgentGoneError,
  agentGoneReason,
  deliverDispatch,
  type PreparedDispatch,
  prepareDispatch,
  type TaskDispatchDeps,
  writeDispatch,
} from '../services/task-dispatch.js'
import type { AdvancePlans } from './advance-plans.use-case.js'
import {
  advanceQuietly,
  FINISHED_PLAN_STATUSES,
  loadPlanView,
  openPlanToRun,
  PLAN_FINISHED_MESSAGE,
  type PlanView,
  type PlanViewDeps,
  type TaskInput,
} from './plan-view.js'
import { loadTeamViews, type SquadView } from './team-view.js'

export interface PlanTaskRedispatchDeps
  extends PlanViewDeps, TaskDispatchDeps, SpendingGateDeps {
  readonly plans: PlanViewDeps['plans'] &
    TaskDispatchDeps['plans'] &
    Pick<PlanRepository, 'createSubtasks'>
  readonly feed: PlanViewDeps['feed'] &
    TaskDispatchDeps['feed'] &
    Pick<FeedRepository, 'createTaskThread'>
  readonly teams: PlanViewDeps['teams'] & TaskDispatchDeps['teams']
  readonly agentRoles: TaskDispatchDeps['agentRoles']
  readonly projects: PlanViewDeps['projects'] & TaskDispatchDeps['projects']
  readonly advancePlans: Pick<AdvancePlans, 'advance'>
  readonly log: ErrorLogPort
  readonly audit: AuditLog
}

/** Um passo que a pessoa destrava: a tarefa, a mudança guardada e o que sai dela. */
export interface Unit {
  readonly task: TaskWithRun
  /** A guarda: a tarefa ainda neste status e sem execução atual. */
  readonly from: TaskStatus
  readonly patch: TaskUpdate
  /** O papel a despachar (numa execução nova). */
  readonly dispatch?: {
    readonly role: TaskRunRole
    readonly agentId: string | null
    readonly note: string | null
    /**
     * Retoma a sessão da tarefa (`--resume`). Só quando quem recebe é o dono dela (o mesmo agente
     * do passo que parou): a sessão de outro agente nunca passa adiante.
     */
    readonly resume: boolean
  }
  /** Squad de um: a subtarefa nova do líder (o passo seguinte a despacha). */
  readonly spawnSolo?: string
}

/** Quem faz o papel na tarefa: o líder distribui e revisa; o resto é de quem faz. */
export function agentOfRole(
  task: Pick<TaskWithRun, 'leaderId' | 'assigneeId'>,
  role: TaskRunRole,
): string | null {
  return role === 'distribute' || role === 'review'
    ? task.leaderId
    : task.assigneeId
}

/**
 * A orientação do passo (como a máquina): a nota da reprova para o líder que distribui, e para
 * quem faz sozinho a subtarefa de uma mãe solo.
 */
export function noteOfRole(
  plan: PlanWithTasks,
  task: TaskWithRun,
  role: TaskRunRole,
): string | null {
  if (role === 'distribute') return task.reworkNote
  const mother = plan.tasks.find((t) => t.id === task.parentId)
  return mother?.solo === true ? mother.reworkNote : null
}

/** As subtarefas da rodada atual da mãe. */
export function childrenOf(plan: PlanWithTasks, mother: TaskWithRun) {
  return plan.tasks.filter(
    (t) => t.parentId === mother.id && t.round === mother.reworks,
  )
}

/** O plano da URL para destravar um passo: terminado → 409 `plan_finished`. */
export async function openPlanToRedispatch(
  deps: PlanTaskRedispatchDeps,
  input: TaskInput,
): Promise<PlanWithTasks> {
  const plan = await openPlanToRun(deps, input)
  if (FINISHED_PLAN_STATUSES.includes(plan.status)) {
    throw new ConflictError('plan_finished', PLAN_FINISHED_MESSAGE)
  }
  return plan
}

/**
 * Grava os passos destravados numa transação só e entrega os despachos depois: para cada um, o
 * `update` com a guarda (status e nenhuma execução atual), o despacho (execução nova, `runId`
 * novo, `resumeSessionId` da sessão da tarefa quando ela é do agente) e a subtarefa solo; o plano volta a `running` a
 * partir de `planFrom`. Antes, as leituras do despacho e o portão do gasto (402 sem crédito) e
 * o agente do papel (saiu → 409 `agent_gone`). Guarda perdida (outro clique, ou o varredor
 * mexeu antes) desfaz tudo e dá `conflict`. Depois, a auditoria e o passo do plano na hora.
 */
export async function redispatch(
  deps: PlanTaskRedispatchDeps,
  input: TaskInput,
  plan: PlanWithTasks,
  units: readonly Unit[],
  options: {
    readonly planFrom: PlanStatus
    readonly conflict: ConflictError
    readonly resumedAfterExpiry: boolean
    readonly audit: { action: string; metadata: Record<string, unknown> }
  },
): Promise<PlanView> {
  const now = deps.clock.now()
  const squads = (await loadTeamViews(deps, plan.companyId)).flatMap(
    (t) => t.squads,
  )
  const prepared = new Map<Unit, PreparedDispatch>()
  for (const unit of units) {
    if (!unit.dispatch) continue
    prepared.set(
      unit,
      await prepare(deps, plan, unit, options.resumedAfterExpiry, squads, now),
    )
  }
  // a guarda (status e nenhuma execução atual) trava a tarefa: o despacho logo depois, na mesma
  // transação, nunca acha outra execução
  await deps.transaction(async (tx) => {
    for (const unit of units) {
      const ok = await tx.plans.updateTask(unit.task.id, unit.patch, {
        status: [unit.from],
        currentRunId: null,
      })
      if (!ok) throw options.conflict
      const dispatch = prepared.get(unit)
      if (dispatch) await writeDispatch(tx, dispatch, now)
      if (unit.spawnSolo !== undefined) {
        await tx.plans.createSubtasks(unit.task.id, [
          { title: unit.task.title, detail: '', assigneeId: unit.spawnSolo },
        ])
      }
    }
    await tx.plans.transitionPlan(plan.id, [options.planFrom], {
      status: 'running',
    })
  })
  for (const dispatch of prepared.values()) deliverDispatch(deps, dispatch)
  await deps.audit.record({
    companyId: plan.companyId,
    actorType: 'person',
    actorId: input.userId,
    action: options.audit.action,
    subjectType: 'Task',
    subjectId: input.taskId,
    outcome: 'success',
    metadata: { planId: plan.id, ...options.audit.metadata },
  })
  await advanceQuietly(deps, plan.id)
  return loadPlanView(deps, input)
}

async function prepare(
  deps: PlanTaskRedispatchDeps,
  plan: PlanWithTasks,
  unit: Unit,
  resumedAfterExpiry: boolean,
  squads: readonly SquadView[],
  now: Date,
): Promise<PreparedDispatch> {
  const { role, agentId, note, resume } = unit.dispatch!
  if (agentId === null) {
    throw new ConflictError('agent_gone', agentGoneReason(null))
  }
  const thread = await deps.feed.createTaskThread(
    plan.companyId,
    plan.projectId,
    unit.task.parentId ?? unit.task.id,
  )
  let prepared: PreparedDispatch
  try {
    prepared = await prepareDispatch(deps, {
      projectId: plan.projectId,
      plan,
      // a tarefa como fica depois do `update` (a sessão e a rodada saem daqui)
      task: { ...unit.task, ...unit.patch },
      threadId: thread.id,
      role,
      agentId,
      resume,
      note,
      resumedAfterExpiry,
    })
  } catch (error) {
    if (!(error instanceof AgentGoneError)) throw error
    throw new ConflictError('agent_gone', error.message)
  }
  await assertCanSpend(deps, {
    companyId: plan.companyId,
    squadId: prepared.squadId,
    squadName: squads.find((s) => s.id === prepared.squadId)?.name ?? null,
    now,
  })
  return prepared
}

/** O squad da tarefa como está agora (líder de fato e membros); `undefined` se sumiu. */
export async function squadNow(
  deps: Pick<PlanTaskRedispatchDeps, 'teams' | 'agentRoles'>,
  plan: PlanWithTasks,
  task: TaskWithRun,
): Promise<SquadView | undefined> {
  const squads = (await loadTeamViews(deps, plan.companyId)).flatMap(
    (t) => t.squads,
  )
  return squads.find((s) => s.id === task.squadId)
}
