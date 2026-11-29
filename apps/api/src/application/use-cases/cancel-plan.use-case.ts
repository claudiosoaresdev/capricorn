import {
  PLAN_STATUSES,
  type RunCancelCommand,
  TASK_STATUSES,
  type TaskStatus,
} from '@capricorn/agents'
import type { AuditLog } from '@capricorn/auth'
import type { FeedRepository } from '@capricorn/database'

import { ConflictError } from '../errors.js'
import type { AgentRepositories } from '../ports/outbound/agent-repositories.port.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import { systemPostText } from '../services/feed-posts.js'
import type { RunHub } from '../services/run-hub.js'
import {
  runnerOfProject,
  type RunnerOfProjectDeps,
} from './agent-chat-access.js'
import type { PersonNames } from './agent-detail.js'
import {
  FINISHED_PLAN_STATUSES,
  loadPlanView,
  openPlanToRun,
  PLAN_FINISHED_MESSAGE,
  type PlanInput,
  type PlanView,
  type PlanViewDeps,
} from './plan-view.js'

/** Tarefas que terminaram (entregues, falhas ou já canceladas): ficam como estão. */
const CLOSED_TASK_STATUSES: readonly TaskStatus[] = [
  'done',
  'failed',
  'cancelled',
]
const OPEN_TASK_STATUSES = TASK_STATUSES.filter(
  (s) => !CLOSED_TASK_STATUSES.includes(s),
)
const OPEN_PLAN_STATUSES = PLAN_STATUSES.filter(
  (s) => !FINISHED_PLAN_STATUSES.includes(s),
)

export interface CancelPlanDeps extends PlanViewDeps, RunnerOfProjectDeps {
  readonly feed: PlanViewDeps['feed'] &
    Pick<FeedRepository, 'findOrCreateGeneral'>
  readonly users: PersonNames
  readonly transaction: AgentRepositories['transaction']
  readonly hub: Pick<RunHub, 'isOnline' | 'send'>
  readonly audit: AuditLog
  readonly clock: ClockPort
  readonly ids: IdGeneratorPort
}

/**
 * "Cancelar plano" (Review Focus 5), numa transação só: o plano vira `cancelled` (transição
 * condicional a partir de um status que ainda anda; terminado, ou cancelado por outra pessoa
 * antes → 409 `plan_finished`), as tarefas abertas viram `cancelled` (as entregues e as que
 * falharam ficam), cada execução atual ainda viva ganha um `run.cancel` na fila e a Geral ganha o
 * "Plano cancelado por {pessoa}". Com o runner ligado, o `run.cancel` sai na hora. Depois disso o
 * varredor não olha mais o plano, as guardas das tarefas canceladas barram qualquer passo que
 * estava no meio, e a execução que esperava a Sua vez para: aprovar o pedido depois só registra
 * (a execução não está mais esperando).
 */
export class CancelPlan {
  constructor(private readonly deps: CancelPlanDeps) {}

  async execute(input: PlanInput): Promise<PlanView> {
    const plan = await openPlanToRun(this.deps, input)
    const { runnerId } = await runnerOfProject(this.deps, plan.projectId)
    const person = await this.deps.users.findById(input.userId)
    const now = this.deps.clock.now()
    const commands = await this.deps.transaction(async (tx) => {
      const cancelled = await tx.plans.transitionPlan(
        plan.id,
        OPEN_PLAN_STATUSES,
        {
          status: 'cancelled',
          finishedAt: now,
          cancelledByUserId: input.userId,
        },
      )
      if (!cancelled) {
        throw new ConflictError('plan_finished', PLAN_FINISHED_MESSAGE)
      }
      for (const task of plan.tasks) {
        await tx.plans.updateTask(
          task.id,
          { status: 'cancelled' },
          { status: OPEN_TASK_STATUSES },
        )
      }
      // relido depois de travar as tarefas: pega também a execução que um passo despachou agora
      const current = (await tx.plans.listByProject(plan.projectId)).find(
        (p) => p.id === plan.id,
      )!
      const alive = current.tasks.flatMap((t) =>
        t.currentRun?.status === 'queued' || t.currentRun?.status === 'running'
          ? [t.currentRun.id]
          : [],
      )
      const queued: RunCancelCommand[] = []
      for (const runId of runnerId === null ? [] : alive) {
        const command: RunCancelCommand = {
          id: this.deps.ids.next(),
          type: 'run.cancel',
          payload: { type: 'run.cancel', runId },
        }
        await tx.cloudCommands.enqueue({
          id: command.id,
          runnerId: runnerId!,
          type: command.type,
          payload: command.payload,
          createdAt: now,
        })
        queued.push(command)
      }
      const general = await tx.feed.findOrCreateGeneral(
        plan.companyId,
        plan.projectId,
      )
      await tx.feed.createPost({
        threadId: general.id,
        type: 'system',
        authorKind: 'system',
        text: systemPostText.planCancelled(person?.name ?? input.userId),
        createdAt: now,
      })
      return { queued, alive: alive.length }
    })
    for (const command of commands.queued)
      this.deps.hub.send(runnerId!, command)
    await this.deps.audit.record({
      companyId: plan.companyId,
      actorType: 'person',
      actorId: input.userId,
      action: 'plan.cancelled',
      subjectType: 'Plan',
      subjectId: plan.id,
      outcome: 'success',
      metadata: {
        projectId: plan.projectId,
        slug: plan.slug,
        runs: commands.alive,
      },
    })
    return loadPlanView(this.deps, input)
  }
}
