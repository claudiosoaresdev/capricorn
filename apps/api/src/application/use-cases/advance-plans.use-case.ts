import type { PlanStatus } from '@capricorn/agents'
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
import {
  type MachineAction,
  type MachineContext,
  type MachineTask,
  stepPlan,
} from '../services/plan-machine.js'
import {
  assertCanSpend,
  type SpendingGateDeps,
} from '../services/spending-gate.js'
import {
  deliverDispatch,
  type PreparedDispatch,
  prepareDispatch,
  type TaskDispatchDeps,
  writeDispatch,
} from '../services/task-dispatch.js'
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

type UpdateAction = Extract<MachineAction, { kind: 'update' }>
/** Um `update` e o que vem depois dele até o próximo (despacho, subtarefa solo, posts, conclusão). */
type Group = { update: UpdateAction; tail: MachineAction[] }

/**
 * O varredor dos planos (a cada 5 s, e na hora ao iniciar um plano): para cada plano ativo monta
 * as tarefas e o mundo de agora, roda a máquina (`stepPlan`) e aplica as ações. O `update` de uma
 * tarefa (com a guarda de status e da execução atual) e o que vem depois dele (despacho, subtarefa
 * solo, posts, conclusão) entram numa transação só, na ordem; guarda perdida desfaz o grupo e o
 * plano para nesta rodada (a próxima relê). Depois grava o status do plano, só a partir do que
 * foi lido (um plano cancelado nunca é sobrescrito). Erro num plano não para os outros: a rodada
 * termina e relança (o varredor põe no log).
 */
export class AdvancePlans {
  constructor(private readonly deps: AdvancePlansDeps) {}

  async execute(): Promise<void> {
    const plans = await this.deps.plans.listActive()
    const errors: unknown[] = []
    for (const plan of plans) {
      try {
        await this.step(plan)
      } catch (error) {
        errors.push(error)
      }
    }
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1) {
      throw new AggregateError(errors, 'falhas ao avançar os planos')
    }
  }

  /** Um passo de um plano só (ex.: logo depois de iniciar). Plano que não anda: nada. */
  async advance(planId: string): Promise<void> {
    const plan = await this.deps.plans.findById(planId)
    if (!plan || !ACTIVE_PLAN_STATUSES.includes(plan.status)) return
    const plans = await this.deps.plans.listByProject(plan.projectId)
    await this.step(plans.find((p) => p.id === planId)!)
  }

  private async step(plan: PlanWithTasks): Promise<void> {
    const ctx = await this.contextOf(plan)
    const machine = plan.tasks.map(toMachine)
    const { actions, planStatus } = stepPlan(machine, ctx)
    const state = new Map(plan.tasks.map((t) => [t.id, t]))
    // o texto final do Documentar (o `complete` vem logo depois do `update` dele)
    const summary = () =>
      machine.find((t) => t.kind === 'document')!.currentRun!.text
    for (const group of groupsOf(actions)) {
      if (!(await this.apply(plan, state, group, summary))) return
    }
    if (planStatus !== plan.status) {
      // só a partir do status lido: cancelado (ou concluído) no meio tempo não é sobrescrito
      await this.deps.plans.transitionPlan(plan.id, [plan.status], {
        status: planStatus,
      })
    }
  }

  /** Aplica um grupo numa transação; `false` se uma guarda perdeu (o plano para nesta rodada). */
  private async apply(
    plan: PlanWithTasks,
    state: Map<string, TaskWithRun>,
    { update, tail }: Group,
    summary: () => string,
  ): Promise<boolean> {
    // a tarefa como fica depois do `update` do grupo (o despacho lê a sessão e a rodada daqui)
    const view = new Map(state)
    view.set(update.taskId, { ...state.get(update.taskId)!, ...update.patch })
    // leituras do despacho antes da transação (resumo, permissões, pedido e thread)
    const prepared = new Map<MachineAction, PreparedDispatch>()
    for (const action of tail) {
      if (action.kind !== 'dispatch') continue
      const task = view.get(action.taskId)!
      const thread = await this.threadOf(plan, task)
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
      if (error instanceof GuardLost) return false
      throw error
    }
    for (const dispatch of prepared.values())
      deliverDispatch(this.deps, dispatch)
    state.set(update.taskId, view.get(update.taskId)!)
    if (update.patch.status === 'failed') {
      await this.deps.audit.record({
        companyId: plan.companyId,
        actorType: 'system',
        action: 'task.failed',
        subjectType: 'Task',
        subjectId: update.taskId,
        outcome: 'success',
        metadata: { planId: plan.id, reason: update.patch.failureReason },
      })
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
    return true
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
    await tx.plans.transitionPlan(plan.id, ACTIVE_PLAN_STATUSES, {
      status: 'completed',
      finishedAt: now,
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
    if (action.kind === 'update') groups.push({ update: action, tail: [] })
    else groups.at(-1)!.tail.push(action)
  }
  return groups
}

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
