import type { PlanWithTasks, TaskWithRun } from '@capricorn/database'

import { ConflictError } from '../errors.js'
import { STATUS_OF_ROLE } from '../services/plan-machine.js'
import {
  agentOfRole,
  childrenOf,
  noteOfRole,
  openPlanToRedispatch,
  type PlanTaskRedispatchDeps,
  redispatch,
  type Unit,
} from './plan-task-redispatch.js'
import {
  type PlanView,
  TASK_NOT_PAUSED_MESSAGE,
  type TaskInput,
  taskOf,
} from './plan-view.js'

export type ResumeTaskDeps = PlanTaskRedispatchDeps

/** Pausada pelo próprio pedido expirado (com o papel pendente). */
const pausedOnItsOwn = (task: TaskWithRun) =>
  task.status === 'paused_no_approval' && task.pendingRole !== null

/**
 * "Retomar e pedir de novo" (decisão 7b): cada passo pausado pelo pedido que expirou volta ao
 * status do papel pendente (sem `pendingRole` nem `pausedApprovalId`: o pedido sai da Sua vez) e
 * é despachado de novo, numa execução nova que retoma a sessão da tarefa (`--resume`) e avisa o
 * agente de que o pedido anterior expirou (ele pede de novo, +24 h). A tarefa pode ser a pausada
 * ou a mãe que só mostra a pausa das filhas (então as filhas pausadas da rodada voltam, e a mãe
 * volta a acompanhá-las). Nada pausado → 409 `task_not_paused`.
 */
export class ResumeTask {
  constructor(private readonly deps: ResumeTaskDeps) {}

  async execute(input: TaskInput): Promise<PlanView> {
    const plan = await openPlanToRedispatch(this.deps, input)
    const units = pausedUnits(plan, taskOf(plan, input.taskId))
    const conflict = new ConflictError(
      'task_not_paused',
      TASK_NOT_PAUSED_MESSAGE,
    )
    if (units.length === 0) throw conflict
    return redispatch(this.deps, input, plan, units, {
      planFrom: 'paused',
      conflict,
      resumedAfterExpiry: true,
      audit: {
        action: 'task.resumed',
        metadata: {
          approvalIds: units.flatMap((u) => u.task.pausedApprovalId ?? []),
        },
      },
    })
  }
}

function pausedUnits(plan: PlanWithTasks, task: TaskWithRun): Unit[] {
  if (pausedOnItsOwn(task)) return [resumeUnit(plan, task)]
  // a mãe só mostra a pausa das filhas (sem papel pendente)
  if (task.status !== 'paused_no_approval') return []
  const paused = childrenOf(plan, task).filter(pausedOnItsOwn)
  if (paused.length === 0) return []
  return [
    ...paused.map((child) => resumeUnit(plan, child)),
    { task, from: 'paused_no_approval', patch: { status: 'working' } },
  ]
}

function resumeUnit(plan: PlanWithTasks, task: TaskWithRun): Unit {
  const role = task.pendingRole!
  return {
    task,
    from: 'paused_no_approval',
    patch: {
      status: STATUS_OF_ROLE[role],
      pendingRole: null,
      pausedApprovalId: null,
    },
    dispatch: {
      role,
      agentId: agentOfRole(task, role),
      note: noteOfRole(plan, task, role),
      // o agente do papel pendente é o da execução que parou: a sessão é dele
      resume: true,
    },
  }
}
