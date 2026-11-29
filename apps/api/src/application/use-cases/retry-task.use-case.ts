import { MAX_REWORKS, type TaskRunRole } from '@capricorn/agents'
import type {
  PlanWithTasks,
  TaskUpdate,
  TaskWithRun,
} from '@capricorn/database'

import { ConflictError } from '../errors.js'
import { reworksReason } from '../services/plan-machine.js'
import { agentGoneReason } from '../services/task-dispatch.js'
import {
  agentOfRole,
  childrenOf,
  noteOfRole,
  openPlanToRedispatch,
  type PlanTaskRedispatchDeps,
  redispatch,
  squadNow,
  type Unit,
} from './plan-task-redispatch.js'
import {
  type PlanView,
  TASK_NOT_FAILED_MESSAGE,
  type TaskInput,
  taskOf,
} from './plan-view.js'

export type RetryTaskDeps = PlanTaskRedispatchDeps

/** O passo que falhou recomeça do zero: tentativas zeradas, sem motivo nem resultado velho. */
const RETRY_PATCH = {
  attempts: 0,
  failureReason: null,
  outcome: null,
  outcomeNote: null,
} satisfies TaskUpdate

/**
 * "Tentar de novo": retoma o passo que falhou, numa execução nova que retoma a sessão da tarefa
 * (`--resume`), com as tentativas zeradas e sem o motivo da falha; o plano `failed` volta a
 * `running`. Sem falha → 409 `task_not_failed`.
 *
 * - subtarefa → ela trabalha de novo, e a mãe que falhou com ela volta a acompanhar as filhas;
 * - Verificar e Documentar → o mesmo papel de novo, com o mesmo agente;
 * - tarefa de trabalho (a rodada é `reworks`, e uma rodada com subtarefas não recebe outras):
 *   - com filhas da rodada que falharam → cada uma de novo, e a mãe volta a acompanhá-las;
 *   - falhou no teto de reprovas → uma rodada nova (`reworks + 1`, com a nota da última reprova):
 *     o líder de agora distribui, ou faz sozinho numa subtarefa nova (squad de um);
 *   - sem filhas na rodada → o líder de agora distribui de novo;
 *   - com as filhas da rodada prontas → o líder que distribuiu revisa de novo;
 *   - com filhas ainda abertas → a mãe volta a acompanhá-las.
 */
export class RetryTask {
  constructor(private readonly deps: RetryTaskDeps) {}

  async execute(input: TaskInput): Promise<PlanView> {
    const plan = await openPlanToRedispatch(this.deps, input)
    const task = taskOf(plan, input.taskId)
    const conflict = new ConflictError(
      'task_not_failed',
      TASK_NOT_FAILED_MESSAGE,
    )
    if (task.status !== 'failed') throw conflict
    return redispatch(
      this.deps,
      input,
      plan,
      await this.unitsOf(plan, task, conflict),
      {
        planFrom: 'failed',
        conflict,
        resumedAfterExpiry: false,
        audit: { action: 'task.retried', metadata: {} },
      },
    )
  }

  private async unitsOf(
    plan: PlanWithTasks,
    task: TaskWithRun,
    conflict: ConflictError,
  ): Promise<Unit[]> {
    switch (task.kind) {
      case 'subtask': {
        const mother = plan.tasks.find((t) => t.id === task.parentId)!
        // subtarefa de uma rodada já reprovada não volta: a rodada de agora é outra
        if (task.round !== mother.reworks) throw conflict
        // as irmãs da rodada que falharam voltam juntas: senão a mãe cairia de novo pela outra
        const failed = childrenOf(plan, mother).filter(
          (c) => c.status === 'failed',
        )
        return [
          ...failed.map((c) => leaf(plan, c, 'work')),
          ...(mother.status === 'failed' ? [followChildren(mother)] : []),
        ]
      }
      case 'verify':
        return [leaf(plan, task, 'verify')]
      case 'document':
        return [leaf(plan, task, 'document')]
      case 'work':
        return this.workUnits(plan, task)
    }
  }

  private async workUnits(
    plan: PlanWithTasks,
    task: TaskWithRun,
  ): Promise<Unit[]> {
    const children = childrenOf(plan, task)
    const failed = children.filter((c) => c.status === 'failed')
    if (failed.length > 0) {
      return [...failed.map((c) => leaf(plan, c, 'work')), followChildren(task)]
    }
    if (atReworkLimit(task)) return this.freshRound(plan, task)
    if (children.length === 0) {
      const squad = await squadNow(this.deps, plan, task)
      return [distribute(plan, task, squad?.leader?.id ?? task.leaderId, {})]
    }
    if (children.every((c) => c.status === 'done')) {
      return [
        {
          task,
          from: 'failed',
          patch: { ...RETRY_PATCH, status: 'reviewing' },
          // quem distribuiu revisa, na sessão dele
          dispatch: {
            role: 'review',
            agentId: task.leaderId,
            note: null,
            resume: true,
          },
        },
      ]
    }
    return [followChildren(task)]
  }

  /** Uma rodada nova depois do teto de reprovas: a nota da última reprova vai junto. */
  private async freshRound(
    plan: PlanWithTasks,
    task: TaskWithRun,
  ): Promise<Unit[]> {
    // a máquina deixa a nota da última reprova (do líder ou do Verificar) em `reworkNote`
    const round = { reworks: task.reworks + 1, reworkNote: task.reworkNote }
    const squad = await squadNow(this.deps, plan, task)
    const leader = squad?.leader?.id ?? task.leaderId
    // como a máquina: squad de um agora, o líder faz sozinho
    if (squad?.agents.length === 1) {
      if (leader === null) {
        throw new ConflictError('agent_gone', agentGoneReason(null))
      }
      return [
        {
          task,
          from: 'failed',
          patch: {
            ...RETRY_PATCH,
            ...round,
            status: 'working',
            leaderId: leader,
            solo: true,
          },
          spawnSolo: leader,
        },
      ]
    }
    return [
      distribute(plan, { ...task, ...round }, leader, {
        ...round,
        solo: false,
      }),
    ]
  }
}

/** Falhou por ter passado do teto de reprovas (o motivo é o da máquina). */
const atReworkLimit = (task: TaskWithRun) =>
  task.reworks >= MAX_REWORKS &&
  task.failureReason === reworksReason(task.reworks + 1)

/** A folha (subtarefa, Verificar ou Documentar) faz o mesmo papel de novo, na sessão dela. */
function leaf(plan: PlanWithTasks, task: TaskWithRun, role: TaskRunRole): Unit {
  return {
    task,
    from: 'failed',
    patch: { ...RETRY_PATCH, status: 'working' },
    dispatch: {
      role,
      agentId: agentOfRole(task, role),
      note: noteOfRole(plan, task, role),
      resume: true,
    },
  }
}

/** A mãe volta a acompanhar as filhas da rodada (a máquina revisa quando todas ficarem prontas). */
function followChildren(task: TaskWithRun): Unit {
  return {
    task,
    from: 'failed',
    patch: { ...RETRY_PATCH, status: 'working' },
  }
}

/**
 * O líder (de agora) distribui de novo, com a nota da reprova da rodada, numa sessão nova: o
 * líder pode ter mudado, e a sessão da tarefa pode ser de outro agente.
 */
function distribute(
  plan: PlanWithTasks,
  task: TaskWithRun,
  leader: string | null,
  round: TaskUpdate,
): Unit {
  return {
    task,
    from: 'failed',
    patch: {
      ...RETRY_PATCH,
      ...round,
      status: 'distributing',
      leaderId: leader,
    },
    dispatch: {
      role: 'distribute',
      agentId: leader,
      note: noteOfRole(plan, task, 'distribute'),
      resume: false,
    },
  }
}
