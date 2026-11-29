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
  leaderNow,
  noteOfRole,
  openPlanToRedispatch,
  type PlanTaskRedispatchDeps,
  redispatch,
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
    return redispatch(this.deps, input, plan, await this.unitsOf(plan, task), {
      planFrom: 'failed',
      conflict,
      resumedAfterExpiry: false,
      audit: { action: 'task.retried', metadata: {} },
    })
  }

  private async unitsOf(
    plan: PlanWithTasks,
    task: TaskWithRun,
  ): Promise<Unit[]> {
    switch (task.kind) {
      case 'subtask': {
        const mother = plan.tasks.find((t) => t.id === task.parentId)!
        return [
          leaf(plan, task, 'work'),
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
      const leader = (await leaderNow(this.deps, plan, task)) ?? task.leaderId
      return [distribute(plan, task, leader, {})]
    }
    if (children.every((c) => c.status === 'done')) {
      return [
        {
          task,
          from: 'failed',
          patch: { ...RETRY_PATCH, status: 'reviewing' },
          dispatch: {
            role: 'review',
            agentId: task.leaderId,
            note: null,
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
    const round = {
      reworks: task.reworks + 1,
      // a reprova do líder deixa a nota no resultado; a do Verificar já não deixa
      reworkNote:
        task.outcome === 'rework' ? task.outcomeNote : task.reworkNote,
    }
    const leader = (await leaderNow(this.deps, plan, task)) ?? task.leaderId
    if (task.solo) {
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
          },
          spawnSolo: leader,
        },
      ]
    }
    return [distribute(plan, { ...task, ...round }, leader, round)]
  }
}

/** Falhou por ter passado do teto de reprovas (o motivo é o da máquina). */
const atReworkLimit = (task: TaskWithRun) =>
  task.reworks >= MAX_REWORKS &&
  task.failureReason === reworksReason(task.reworks + 1)

/** A folha (subtarefa, Verificar ou Documentar) faz o mesmo papel de novo. */
function leaf(plan: PlanWithTasks, task: TaskWithRun, role: TaskRunRole): Unit {
  return {
    task,
    from: 'failed',
    patch: { ...RETRY_PATCH, status: 'working' },
    dispatch: {
      role,
      agentId: agentOfRole(task, role),
      note: noteOfRole(plan, task, role),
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

/** O líder (de agora) distribui de novo, com a nota da reprova da rodada. */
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
    },
  }
}
