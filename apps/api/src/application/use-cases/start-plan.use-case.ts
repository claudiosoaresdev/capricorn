import type { AuditLog } from '@capricorn/auth'
import type { FeedRepository } from '@capricorn/database'

import { ConflictError } from '../errors.js'
import type { AgentRepositories } from '../ports/outbound/agent-repositories.port.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { ErrorLogPort } from '../ports/outbound/error-log.port.js'
import { systemPostText } from '../services/feed-posts.js'
import type { AdvancePlans } from './advance-plans.use-case.js'
import {
  runnerOfProject,
  type RunnerOfProjectDeps,
} from './agent-chat-access.js'
import {
  advanceQuietly,
  loadPlanView,
  openPlanToRun,
  PLAN_NOT_AWAITING_START_MESSAGE,
  type PlanInput,
  type PlanView,
  type PlanViewDeps,
} from './plan-view.js'
import { PROJECT_WITHOUT_RUNNER_MESSAGE } from './send-chat-message.use-case.js'

const notAwaitingStart = () =>
  new ConflictError('plan_not_awaiting_start', PLAN_NOT_AWAITING_START_MESSAGE)

export interface StartPlanDeps extends PlanViewDeps, RunnerOfProjectDeps {
  readonly feed: PlanViewDeps['feed'] &
    Pick<FeedRepository, 'findOrCreateGeneral' | 'createTaskThread'>
  readonly transaction: AgentRepositories['transaction']
  readonly advancePlans: Pick<AdvancePlans, 'advance'>
  readonly log: ErrorLogPort
  readonly audit: AuditLog
  readonly clock: ClockPort
}

/**
 * "▶ Iniciar plano": o rascunho começa (`awaiting_start → running`, transição condicional: de
 * dois cliques ao mesmo tempo, ou de um rascunho que a Capri acabou de substituir, só um vence e
 * o outro leva 409 `plan_not_awaiting_start`). Na mesma transação nascem a Geral (se faltar) e
 * uma thread por tarefa de cima, com o "Capri criou a tarefa" em cada uma e o "Plano começou" na
 * Geral. Depois, a auditoria e o primeiro passo do plano na hora.
 */
export class StartPlan {
  constructor(private readonly deps: StartPlanDeps) {}

  async execute(input: PlanInput): Promise<PlanView> {
    const plan = await openPlanToRun(this.deps, input)
    // já começou ou foi substituído: isso vale antes do computador (a transição confere de novo)
    if (plan.status !== 'awaiting_start') throw notAwaitingStart()
    const { runnerId } = await runnerOfProject(this.deps, plan.projectId)
    if (runnerId === null) {
      throw new ConflictError(
        'project_without_runner',
        PROJECT_WITHOUT_RUNNER_MESSAGE,
      )
    }
    const now = this.deps.clock.now()
    const tops = plan.tasks.filter((t) => t.parentId === null)
    await this.deps.transaction(async (tx) => {
      const started = await tx.plans.transitionPlan(
        plan.id,
        ['awaiting_start'],
        { status: 'running', startedByUserId: input.userId, startedAt: now },
      )
      if (!started) throw notAwaitingStart()
      const general = await tx.feed.findOrCreateGeneral(
        plan.companyId,
        plan.projectId,
      )
      for (const task of tops) {
        const thread = await tx.feed.createTaskThread(
          plan.companyId,
          plan.projectId,
          task.id,
        )
        await tx.feed.createPost({
          threadId: thread.id,
          type: 'system',
          authorKind: 'system',
          text: systemPostText.taskCreated(task.acceptance),
          createdAt: now,
        })
      }
      await tx.feed.createPost({
        threadId: general.id,
        type: 'system',
        authorKind: 'system',
        text: systemPostText.planStarted(plan.title, tops.length),
        createdAt: now,
      })
    })
    await this.deps.audit.record({
      companyId: plan.companyId,
      actorType: 'person',
      actorId: input.userId,
      action: 'plan.started',
      subjectType: 'Plan',
      subjectId: plan.id,
      outcome: 'success',
      metadata: { projectId: plan.projectId, slug: plan.slug },
    })
    await advanceQuietly(this.deps, plan.id)
    return loadPlanView(this.deps, input)
  }
}
