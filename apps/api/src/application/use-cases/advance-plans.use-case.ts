import type { PlanStatus } from '@capricorn/agents'
import { MAX_TASK_ATTEMPTS } from '@capricorn/agents'
import type { AuditLog } from '@capricorn/auth'
import { RANK_ORDER } from '@capricorn/authz'
import type {
  AgentTransactionRepositories,
  FeedRepository,
  PlanRepository,
  PlanWithTasks,
  TaskWithRun,
  TeamRepository,
} from '@capricorn/database'

import { PaymentRequiredError } from '../errors.js'
import { systemPostText } from '../services/feed-posts.js'
import {
  type MachineAction,
  type MachineContext,
  type MachineTask,
  stepPlan,
} from '../services/plan-machine.js'
import { throwAll } from '../services/round-errors.js'
import {
  assertCanSpend,
  type SpendingGateDeps,
} from '../services/spending-gate.js'
import {
  AgentGoneError,
  deliverDispatch,
  DispatchConflictError,
  type PreparedDispatch,
  prepareDispatch,
  type TaskDispatchDeps,
  writeDispatch,
} from '../services/task-dispatch.js'
import { runnerOfProject } from './agent-chat-access.js'
import { type AgentCard, loadTeamViews, type SquadView } from './team-view.js'

/** Planos que o varredor olha (cancelado, concluído, rascunho e substituído ficam de fora). */
const ACTIVE_PLAN_STATUSES: readonly PlanStatus[] = [
  'running',
  'paused',
  'no_credit',
  'failed',
]

export interface AdvancePlansDeps extends TaskDispatchDeps, SpendingGateDeps {
  readonly plans: TaskDispatchDeps['plans'] &
    Pick<
      PlanRepository,
      'listActive' | 'findById' | 'listAssigneeIds' | 'transitionPlan'
    >
  readonly feed: TaskDispatchDeps['feed'] &
    Pick<FeedRepository, 'createTaskThread'>
  readonly teams: TaskDispatchDeps['teams'] & Pick<TeamRepository, 'findCapri'>
  readonly audit: AuditLog
}

/** A guarda de um `update` perdeu: outra rodada (ou uma pessoa) mexeu na tarefa antes. */
class GuardLost extends Error {}

/** Um grupo de ações que deu erro: pulado nesta rodada (o resto do passo segue). */
export class PlanStepError extends Error {
  constructor(
    readonly planId: string,
    readonly taskId: string,
    cause: unknown,
  ) {
    super(
      `plano ${planId}, tarefa ${taskId}: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    )
  }
}

/** O projeto do plano ficou sem computador: o plano espera (avisado uma vez por processo). */
export class PlanWithoutRunnerError extends Error {
  constructor(readonly planId: string) {
    super(`plano ${planId}: o projeto não tem computador; o plano espera`)
  }
}

type UpdateAction = Extract<MachineAction, { kind: 'update' }>
/**
 * Um `update` e o que vem depois dele até o próximo (despacho, subtarefa solo, posts, conclusão).
 * Um `update` com `join` (as dependências reprovadas pelo Verificar) entra no `tail` do grupo.
 */
type Group = { update: UpdateAction; tail: MachineAction[] }
/** `stop`: guarda perdida (o plano para nesta rodada); `failed`: tarefa de cima falhou aqui. */
type Outcome = 'applied' | 'stop' | 'failed'

const ROUND_FAILED = 'falhas ao avançar os planos'

/**
 * O varredor dos planos (a cada 5 s, e na hora ao iniciar um plano): para cada plano ativo monta
 * as tarefas e o mundo de agora, roda a máquina (`stepPlan`) e aplica as ações. O `update` de uma
 * tarefa (com a guarda de status e da execução atual) e o que vem depois dele (despacho, subtarefa
 * solo, posts, conclusão) entram numa transação só, na ordem; guarda perdida (ou tarefa já
 * ocupada) desfaz o grupo e o plano para nesta rodada (a próxima relê). Grupo que dá erro é pulado
 * e o passo segue; despacho para agente que saiu faz a tarefa falhar. Projeto sem computador: o
 * plano espera, avisado uma vez. Depois grava o status do plano, só a partir do que foi lido (um
 * plano cancelado nunca é sobrescrito). Os erros da rodada são relançados no fim (o varredor põe
 * no log), sem parar os outros planos.
 */
export class AdvancePlans {
  /** Planos já avisados de que o projeto ficou sem computador (neste processo). */
  private readonly withoutRunner = new Set<string>()

  constructor(private readonly deps: AdvancePlansDeps) {}

  async execute(): Promise<void> {
    const plans = await this.deps.plans.listActive()
    const errors: unknown[] = []
    for (const plan of plans) {
      try {
        await this.step(plan, errors)
      } catch (error) {
        errors.push(error)
      }
    }
    throwAll(errors, ROUND_FAILED)
  }

  /** Um passo de um plano só (ex.: logo depois de iniciar). Plano que não anda: nada. */
  async advance(planId: string): Promise<void> {
    const plan = await this.deps.plans.findById(planId)
    if (!plan || !ACTIVE_PLAN_STATUSES.includes(plan.status)) return
    const plans = await this.deps.plans.listByProject(plan.projectId)
    const errors: unknown[] = []
    await this.step(
      plans.find((p) => p.id === planId)!,
      errors,
    )
    throwAll(errors, ROUND_FAILED)
  }

  private async step(plan: PlanWithTasks, errors: unknown[]): Promise<void> {
    const { runnerId } = await runnerOfProject(this.deps, plan.projectId)
    if (runnerId === null) {
      if (!this.withoutRunner.has(plan.id)) {
        this.withoutRunner.add(plan.id)
        errors.push(new PlanWithoutRunnerError(plan.id))
      }
      return
    }
    const ctx = await this.contextOf(plan)
    const machine = plan.tasks.map(toMachine)
    const { actions, planStatus } = stepPlan(machine, ctx)
    let status = planStatus
    const state = new Map(plan.tasks.map((t) => [t.id, t]))
    // o texto final do Documentar (o `complete` vem logo depois do `update` dele)
    const summary = () =>
      machine.find((t) => t.kind === 'document')!.currentRun!.text
    for (const group of groupsOf(actions)) {
      let outcome: Outcome
      try {
        outcome = await this.apply(plan, state, group, summary)
      } catch (error) {
        errors.push(new PlanStepError(plan.id, group.update.taskId, error))
        continue
      }
      if (outcome === 'stop') return
      if (outcome === 'failed') status = 'failed'
    }
    if (status !== plan.status) {
      // só a partir do status lido: cancelado (ou concluído) no meio tempo não é sobrescrito
      await this.deps.plans.transitionPlan(plan.id, [plan.status], { status })
    }
  }

  /** Aplica um grupo numa transação (ou a falha da tarefa, se o agente do despacho saiu). */
  private async apply(
    plan: PlanWithTasks,
    state: Map<string, TaskWithRun>,
    { update, tail }: Group,
    summary: () => string,
  ): Promise<Outcome> {
    // as tarefas como ficam depois dos `update` do grupo (o despacho lê a sessão e a rodada daqui)
    const updates = [update, ...tail.filter(isUpdate)]
    const view = new Map(state)
    for (const u of updates) {
      view.set(u.taskId, { ...view.get(u.taskId)!, ...u.patch })
    }
    // leituras do despacho antes da transação (resumo, permissões, pedido e thread)
    const prepared = new Map<MachineAction, PreparedDispatch>()
    for (const action of tail) {
      if (action.kind !== 'dispatch') continue
      const task = view.get(action.taskId)!
      const thread = await this.threadOf(plan, task)
      try {
        prepared.set(
          action,
          await prepareDispatch(this.deps, {
            projectId: plan.projectId,
            plan,
            task,
            threadId: thread.id,
            role: action.role,
            agentId: action.agentId,
            resume: action.resume,
            note: action.note,
          }),
        )
      } catch (error) {
        // o agente de uma dependência (`join`) saiu: o grupo inteiro fica para a próxima rodada
        if (
          !(error instanceof AgentGoneError) ||
          action.taskId !== update.taskId
        ) {
          throw error
        }
        return this.failGone(plan, state, update, error.message)
      }
    }
    const now = this.deps.clock.now()
    try {
      await this.deps.transaction(async (tx) => {
        for (const action of [update, ...tail]) {
          await this.applyOne(tx, plan, view, action, {
            prepared,
            now,
            summary,
            runId: update.runId,
          })
        }
      })
    } catch (error) {
      if (
        error instanceof GuardLost ||
        error instanceof DispatchConflictError
      ) {
        return 'stop'
      }
      throw error
    }
    for (const dispatch of prepared.values())
      deliverDispatch(this.deps, dispatch)
    for (const u of updates) {
      state.set(u.taskId, view.get(u.taskId)!)
      if (u.patch.status === 'failed') {
        await this.auditFailed(plan, u.taskId, u.patch.failureReason)
      }
    }
    if (tail.some((a) => a.kind === 'complete')) {
      await this.deps.audit.record({
        companyId: plan.companyId,
        actorType: 'system',
        action: 'plan.completed',
        subjectType: 'Plan',
        subjectId: plan.id,
        outcome: 'success',
        metadata: { projectId: plan.projectId, slug: plan.slug },
      })
    }
    return 'applied'
  }

  /**
   * O agente do despacho saiu: no lugar do grupo, a tarefa falha (com a guarda do `update`, que
   * também consome a execução terminada) e ganha o post de falha de sempre; "Tentar de novo"
   * despacha de novo depois.
   */
  private async failGone(
    plan: PlanWithTasks,
    state: Map<string, TaskWithRun>,
    update: UpdateAction,
    reason: string,
  ): Promise<Outcome> {
    const task = state.get(update.taskId)!
    const now = this.deps.clock.now()
    const patch = {
      ...update.patch,
      status: 'failed' as const,
      pendingRole: null,
      failureReason: reason,
    }
    try {
      await this.deps.transaction(async (tx) => {
        const ok = await tx.plans.updateTask(update.taskId, patch, {
          status: [update.from],
          currentRunId: update.runId,
        })
        if (!ok) throw new GuardLost()
        const thread = await this.threadOf(plan, task, tx.feed)
        await tx.feed.createPost({
          threadId: thread.id,
          type: 'system',
          authorKind: 'system',
          text: systemPostText.failed(task.title, MAX_TASK_ATTEMPTS),
          runId: update.runId,
          createdAt: now,
        })
      })
    } catch (error) {
      if (error instanceof GuardLost) return 'stop'
      throw error
    }
    state.set(update.taskId, { ...task, ...patch })
    await this.auditFailed(plan, update.taskId, reason)
    return task.parentId === null ? 'failed' : 'applied'
  }

  private async auditFailed(
    plan: PlanWithTasks,
    taskId: string,
    reason: string | null | undefined,
  ): Promise<void> {
    await this.deps.audit.record({
      companyId: plan.companyId,
      actorType: 'system',
      action: 'task.failed',
      subjectType: 'Task',
      subjectId: taskId,
      outcome: 'success',
      metadata: { planId: plan.id, reason },
    })
  }

  /** A thread da tarefa de cima (subtarefa fala na da mãe), criada se faltar. */
  private threadOf(
    plan: PlanWithTasks,
    task: Pick<TaskWithRun, 'id' | 'parentId'>,
    feed: Pick<FeedRepository, 'createTaskThread'> = this.deps.feed,
  ) {
    return feed.createTaskThread(
      plan.companyId,
      plan.projectId,
      task.parentId ?? task.id,
    )
  }

  private async applyOne(
    tx: AgentTransactionRepositories,
    plan: PlanWithTasks,
    view: Map<string, TaskWithRun>,
    action: MachineAction,
    {
      prepared,
      now,
      summary,
      runId,
    }: {
      prepared: Map<MachineAction, PreparedDispatch>
      now: Date
      summary: () => string
      /** A execução que o `update` do grupo consumiu (o relato aponta para ela). */
      runId: string | null
    },
  ): Promise<void> {
    switch (action.kind) {
      case 'update': {
        const ok = await tx.plans.updateTask(action.taskId, action.patch, {
          status: [action.from],
          currentRunId: action.runId,
        })
        if (!ok) throw new GuardLost()
        return
      }
      case 'dispatch':
        return writeDispatch(tx, prepared.get(action)!, now)
      case 'spawnSolo': {
        const mother = view.get(action.parentId)!
        await tx.plans.createSubtasks(action.parentId, [
          { title: mother.title, detail: '', assigneeId: action.assigneeId },
        ])
        return
      }
      case 'post': {
        const thread = await this.threadOf(
          plan,
          view.get(action.taskId)!,
          tx.feed,
        )
        await tx.feed.createPost({
          threadId: thread.id,
          type: action.type,
          authorKind: action.authorAgentId === null ? 'system' : 'agent',
          authorAgentId: action.authorAgentId,
          text: action.text,
          runId,
          createdAt: now,
        })
        return
      }
      case 'complete':
        return this.complete(tx, plan, summary(), now)
    }
  }

  /**
   * Plano concluído: o texto final do Documentar vira mensagem da Capri no chat do plano e relato
   * dela na Geral; o plano fecha com `finishedAt` (só a partir de um status ativo).
   */
  private async complete(
    tx: AgentTransactionRepositories,
    plan: PlanWithTasks,
    text: string,
    now: Date,
  ): Promise<void> {
    // cancelado (ou fechado) no meio tempo: nada de mensagem nem relato
    const closed = await tx.plans.transitionPlan(
      plan.id,
      ACTIVE_PLAN_STATUSES,
      {
        status: 'completed',
        finishedAt: now,
      },
    )
    if (!closed) throw new GuardLost()
    const run = plan.tasks.find((t) => t.kind === 'document')!.currentRun!
    await tx.chatMessages.create({
      chatId: plan.chatId,
      role: 'agent',
      text,
      status: 'done',
      runId: run.id,
      createdAt: now,
    })
    const general = await tx.feed.findOrCreateGeneral(
      plan.companyId,
      plan.projectId,
    )
    await tx.feed.createPost({
      threadId: general.id,
      type: 'report',
      authorKind: 'agent',
      authorAgentId: run.agentId,
      text,
      runId: run.id,
      createdAt: now,
    })
  }

  /** O mundo de agora para a máquina: líderes, squads, crédito, revisor e nomes. */
  private async contextOf(plan: PlanWithTasks): Promise<MachineContext> {
    const [teams, capri, delivered] = await Promise.all([
      loadTeamViews(this.deps, plan.companyId),
      this.deps.teams.findCapri(plan.companyId),
      this.deps.plans.listAssigneeIds(plan.id),
    ])
    const squads = teams.flatMap((team) => team.squads)
    const members = squads.flatMap((squad) =>
      squad.agents.map((agent) => ({ ...agent, squadId: squad.id })),
    )
    const capriId = capri?.id ?? ''
    const blocked = await this.creditOf(plan.companyId, squads)
    return {
      capriId,
      leaderOf: new Map(squads.map((s) => [s.id, s.leader?.id ?? null])),
      squadSize: new Map(squads.map((s) => [s.id, s.agents.length])),
      agentSquad: new Map<string, string | null>([
        [capriId, null],
        ...members.map((a): [string, string] => [a.id, a.squadId]),
      ]),
      creditBlocked: (squadId) => blocked.get(squadId) === true,
      verifierCandidate: verifierOf(members, capriId, new Set(delivered)),
      agentNames: new Map([
        ...(capri ? [[capri.id, capri.name] as const] : []),
        ...members.map((a) => [a.id, a.name] as const),
      ]),
      squadNames: new Map(squads.map((s) => [s.id, s.name])),
    }
  }

  /** "Sem crédito" de cada squad (e da empresa, `null`) agora, pelo mesmo portão do chat. */
  private async creditOf(
    companyId: string,
    squads: readonly SquadView[],
  ): Promise<Map<string | null, boolean>> {
    const now = this.deps.clock.now()
    const blocked = new Map<string | null, boolean>()
    for (const squad of [null, ...squads]) {
      const key = squad?.id ?? null
      try {
        await assertCanSpend(this.deps, {
          companyId,
          squadId: key,
          squadName: squad?.name ?? null,
          now,
        })
        blocked.set(key, false)
      } catch (error) {
        if (!(error instanceof PaymentRequiredError)) throw error
        blocked.set(key, true)
      }
    }
    return blocked
  }
}

/**
 * Grupos de ações: cada `update` abre um, e o que vem depois dele (até o próximo) entra junto. A
 * máquina sempre põe o `update` de uma tarefa antes do despacho, dos posts e da conclusão dela.
 */
function groupsOf(actions: readonly MachineAction[]): Group[] {
  const groups: Group[] = []
  for (const action of actions) {
    if (action.kind === 'update' && action.join !== true) {
      groups.push({ update: action, tail: [] })
    } else groups.at(-1)!.tail.push(action)
  }
  return groups
}

const isUpdate = (action: MachineAction): action is UpdateAction =>
  action.kind === 'update'

/**
 * Revisor do "Verificar os critérios": agente de squad com rank ≥ Especialista, fora da Capri e
 * de quem entregou subtarefa no plano; o de maior rank e, no empate, o contratado primeiro.
 */
function verifierOf(
  members: readonly AgentCard[],
  capriId: string,
  delivered: ReadonlySet<string>,
): string | null {
  const [best] = members
    .filter(
      (a) =>
        a.id !== capriId &&
        !delivered.has(a.id) &&
        RANK_ORDER[a.rank] >= RANK_ORDER.specialist,
    )
    .sort(
      (a, b) =>
        RANK_ORDER[b.rank] - RANK_ORDER[a.rank] ||
        a.hiredAt.getTime() - b.hiredAt.getTime(),
    )
  return best?.id ?? null
}

/** A tarefa como a máquina lê (`Run.resultText ?? ''` e o papel da execução). */
function toMachine(task: TaskWithRun): MachineTask {
  const run = task.currentRun
  return {
    id: task.id,
    parentId: task.parentId,
    n: task.n,
    title: task.title,
    kind: task.kind,
    status: task.status,
    dependsOn: task.dependsOn,
    solo: task.solo,
    round: task.round,
    squadId: task.squadId,
    assigneeId: task.assigneeId,
    leaderId: task.leaderId,
    verifierId: task.verifierId,
    attempts: task.attempts,
    reworks: task.reworks,
    outcome: task.outcome,
    outcomeNote: task.outcomeNote,
    reworkNote: task.reworkNote,
    failureReason: task.failureReason,
    pendingRole: task.pendingRole,
    pausedApprovalId: task.pausedApprovalId,
    currentRun: run && {
      id: run.id,
      agentId: run.agentId,
      status: run.status,
      // execução de tarefa sempre grava o papel
      role: run.taskRole!,
      error: run.error,
      text: run.resultText ?? '',
      sessionId: run.sessionId,
    },
  }
}
