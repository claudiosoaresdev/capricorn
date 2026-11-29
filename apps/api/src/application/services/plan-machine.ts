import {
  MAX_REWORKS,
  MAX_TASK_ATTEMPTS,
  type PlanStatus,
  type TaskKind,
  type TaskRunRole,
  type TaskStatus,
} from '@capricorn/agents'
import type { RunStatusName } from '@capricorn/database'

import { systemPostText } from './feed-posts.js'

/** A execução atual da tarefa (`Task.currentRun`), como o varredor a leu. */
export interface MachineRun {
  id: string
  agentId: string
  status: RunStatusName
  role: TaskRunRole
  error: string | null
  /** Texto final da execução (`Run.resultText`). */
  text: string
  sessionId: string | null
}

/** Uma tarefa do plano (de cima ou subtarefa) com a execução atual. */
export interface MachineTask {
  id: string
  parentId: string | null
  n: number
  title: string
  kind: TaskKind
  status: TaskStatus
  dependsOn: number[]
  solo: boolean
  /** Rodada da subtarefa (`reworks` da mãe quando nasceu). */
  round: number
  squadId: string | null
  assigneeId: string | null
  leaderId: string | null
  verifierId: string | null
  attempts: number
  reworks: number
  outcome: 'done' | 'rework' | null
  outcomeNote: string | null
  reworkNote: string | null
  failureReason: string | null
  pendingRole: TaskRunRole | null
  pausedApprovalId: string | null
  currentRun: MachineRun | null
}

/** O mundo de agora, fora do plano: líderes, squads, crédito, revisor e nomes para os posts. */
export interface MachineContext {
  capriId: string
  /** Líder efetivo de cada squad agora (`null` = ninguém pode liderar). */
  leaderOf: ReadonlyMap<string, string | null>
  squadSize: ReadonlyMap<string, number>
  /** Squad de cada agente agora (a Capri não tem). */
  agentSquad: ReadonlyMap<string, string | null>
  /** Limite de gasto atingido para o squad (ou só a empresa, com `null`). */
  creditBlocked: (squadId: string | null) => boolean
  /** Especialista+ fora da Capri e de quem entregou no plano (maior rank, `hiredAt` mais antigo). */
  verifierCandidate: string | null
  agentNames: ReadonlyMap<string, string>
  squadNames: ReadonlyMap<string, string>
}

/**
 * Campos que a máquina muda numa tarefa (vão direto para `TaskUpdate`). `currentRunId: null` e
 * `sessionId` aparecem quando a decisão consumiu a execução terminada da tarefa.
 */
export type TaskPatch = Partial<
  Pick<
    MachineTask,
    | 'status'
    | 'leaderId'
    | 'assigneeId'
    | 'verifierId'
    | 'solo'
    | 'attempts'
    | 'reworks'
    | 'outcome'
    | 'outcomeNote'
    | 'reworkNote'
    | 'failureReason'
    | 'pendingRole'
  >
> & { currentRunId?: null; sessionId?: string }

export type MachineAction =
  | {
      kind: 'update'
      taskId: string
      /** Status e execução que a máquina viu: a guarda do `updateTask`. */
      from: TaskStatus
      runId: string | null
      patch: TaskPatch
      /**
       * Entra no grupo (transação) do `update` anterior em vez de abrir outro: a reprova do
       * Verificar devolve as dependências junto com o próprio Verificar, tudo ou nada.
       */
      join?: true
    }
  | {
      kind: 'dispatch'
      taskId: string
      role: TaskRunRole
      agentId: string
      resume: boolean
      note: string | null
    }
  | { kind: 'spawnSolo'; parentId: string; assigneeId: string }
  | {
      kind: 'post'
      taskId: string
      type: 'system' | 'report' | 'decision'
      text: string
      authorAgentId: string | null
    }
  | { kind: 'complete' }

export interface PlanStep {
  actions: MachineAction[]
  planStatus: PlanStatus
}

/** Motivo da falha quando a execução terminou sem erro mas sem o resultado da etapa. */
export const NO_STEP_RESULT_REASON = 'Terminou sem concluir a etapa.'

/** Motivo da falha depois do teto de reprovas. */
export const reworksReason = (reworks: number) => `${reworks} reprovas`

const ACTIVE_RUN: ReadonlySet<RunStatusName> = new Set(['queued', 'running'])

/** Status da tarefa enquanto a execução de cada papel roda. */
export const STATUS_OF_ROLE: Record<TaskRunRole, TaskStatus> = {
  distribute: 'distributing',
  review: 'reviewing',
  work: 'working',
  verify: 'working',
  document: 'working',
  reply: 'working',
}

type UpdateAction = Extract<MachineAction, { kind: 'update' }>

/** Cópia viva da tarefa durante o passo, com a original para a guarda. */
type Live = MachineTask & { readonly origin: MachineTask }

/**
 * Um passo da máquina de estados do plano, sem I/O: lê as tarefas e o contexto e devolve as ações
 * para o `AdvancePlans` aplicar, na ordem, e o status do plano depois delas. Subtarefas são vistas
 * antes das mães e as de cima por `n`, sobre o estado já mudado neste passo (uma dependência que
 * termina agora libera a seguinte no mesmo passo). Nunca despacha para tarefa com execução
 * `queued`/`running` nem para tarefa sem execução em andamento; decide pela execução atual
 * terminada, uma vez (o `update` limpa `currentRunId`).
 */
export function stepPlan(
  tasks: readonly MachineTask[],
  ctx: MachineContext,
): PlanStep {
  const step = new PlanStepper(tasks, ctx)
  step.run()
  return { actions: step.actions, planStatus: step.planStatus() }
}

class PlanStepper {
  readonly actions: MachineAction[] = []
  private readonly updates = new Map<string, UpdateAction>()
  /** Os `update` novos entram no grupo do anterior (`join`). */
  private joining = false
  private readonly top: Live[]
  private readonly subs: Live[]

  constructor(
    tasks: readonly MachineTask[],
    private readonly ctx: MachineContext,
  ) {
    const live = tasks.map((t): Live => ({ ...t, origin: t }))
    this.top = live.filter((t) => t.parentId === null).sort((a, b) => a.n - b.n)
    this.subs = this.top.flatMap((p) =>
      live.filter((t) => t.parentId === p.id).sort((a, b) => a.n - b.n),
    )
  }

  run(): void {
    for (const t of [...this.subs, ...this.top]) this.stepTask(t)
  }

  planStatus(): PlanStatus {
    const has = (status: TaskStatus) =>
      this.top.some((t) => t.status === status)
    if (this.top.some((t) => t.kind === 'document' && t.status === 'done')) {
      return 'completed'
    }
    if (has('failed')) return 'failed'
    if (has('paused_no_approval')) return 'paused'
    if (has('paused_no_credit')) return 'no_credit'
    return 'running'
  }

  private stepTask(t: Live): void {
    if (t.status === 'paused_no_credit' && t.pendingRole !== null) {
      this.resumeCredit(t, t.pendingRole)
      return
    }
    switch (t.kind) {
      case 'work':
        return this.stepWork(t)
      case 'subtask':
        return this.stepSubtask(t)
      case 'verify':
        return this.stepVerify(t)
      case 'document':
        return this.stepDocument(t)
    }
  }

  private stepWork(t: Live): void {
    switch (t.status) {
      case 'pending':
      case 'waiting_leader':
        if (this.depsDone(t)) this.startWork(t, t.reworkNote)
        return
      case 'distributing':
        return this.onRun(t, (run) => {
          if (this.children(t).length > 0) {
            this.update(t, { status: 'working', attempts: 0, reworkNote: null })
          } else {
            this.fail(t, run)
          }
        })
      case 'working':
        return this.childrenPhase(t)
      case 'paused_no_approval':
      case 'paused_no_credit':
        // sem `pendingRole` a pausa é só exibição das filhas; com ele, é da própria tarefa
        if (t.pendingRole === null) this.childrenPhase(t)
        return
      case 'reviewing':
        return this.onRun(t, (run) => {
          if (t.outcome === 'done') {
            this.update(t, { status: 'done' })
            this.post(t, 'report', run.text, run.agentId)
          } else if (t.outcome === 'rework') {
            this.rework(t, t.outcomeNote)
          } else {
            this.fail(t, run)
          }
        })
      default:
        return
    }
  }

  private stepSubtask(t: Live): void {
    if (t.status === 'pending') {
      const assignee = t.assigneeId
      if (this.motherOpen(t) && assignee !== null) {
        this.update(t, { status: 'working' })
        this.dispatch(t, 'work', assignee, false)
      }
      return
    }
    if (t.status === 'working') {
      this.onRun(t, (run) => {
        this.update(t, { status: 'done' })
        this.post(t, 'report', run.text, run.agentId)
      })
    }
  }

  private stepVerify(t: Live): void {
    switch (t.status) {
      case 'pending':
      case 'waiting_reviewer': {
        if (!this.depsDone(t)) return
        const reviewer = t.verifierId ?? this.ctx.verifierCandidate
        if (reviewer === null) {
          if (t.status === 'pending') {
            this.update(t, { status: 'waiting_reviewer' })
            this.post(t, 'system', systemPostText.waitingReviewer, null)
          }
          return
        }
        this.update(t, {
          verifierId: reviewer,
          assigneeId: reviewer,
          status: 'working',
        })
        this.dispatch(t, 'verify', reviewer, false)
        return
      }
      case 'working':
        return this.onRun(t, (run) => {
          if (t.outcome === 'done') {
            this.update(t, { status: 'done' })
            this.post(
              t,
              'system',
              systemPostText.verifiedBy(this.name(run.agentId)),
              null,
            )
          } else if (t.outcome === 'rework') {
            const note = t.outcomeNote
            // o Verificar volta a esperar e as dependências voltam ao líder numa transação só:
            // se uma delas não grava, o Verificar não roda de novo sobre o trabalho de antes
            this.update(t, {
              status: 'pending',
              outcome: null,
              outcomeNote: null,
              attempts: 0,
            })
            const works = this.deps(t).filter((d) => d.kind === 'work')
            this.joining = true
            for (const dep of works) this.rework(dep, note)
            this.joining = false
          } else {
            this.fail(t, run)
          }
        })
      default:
        return
    }
  }

  private stepDocument(t: Live): void {
    if (t.status === 'pending') {
      if (!this.depsDone(t)) return
      this.update(t, { assigneeId: this.ctx.capriId, status: 'working' })
      this.dispatch(t, 'document', this.ctx.capriId, false)
      return
    }
    if (t.status === 'working') {
      this.onRun(t, (run) => {
        if (t.outcome === 'done') {
          this.update(t, { status: 'done' })
          this.actions.push({ kind: 'complete' })
        } else {
          this.fail(t, run)
        }
      })
    }
  }

  /**
   * Começa (ou recomeça, no rework) uma tarefa de trabalho com o líder de agora: sem líder espera;
   * squad de um, o líder faz sozinho numa subtarefa; senão o líder distribui.
   */
  private startWork(t: Live, note: string | null): void {
    const squadId = t.squadId
    const leader =
      squadId === null ? null : (this.ctx.leaderOf.get(squadId) ?? null)
    if (squadId === null || leader === null) {
      if (t.status !== 'waiting_leader') {
        this.update(t, { status: 'waiting_leader' })
        this.post(t, 'system', systemPostText.waitingLeader, null)
      }
      return
    }
    if (this.ctx.squadSize.get(squadId) === 1) {
      this.update(t, { leaderId: leader, solo: true, status: 'working' })
      this.actions.push({
        kind: 'spawnSolo',
        parentId: t.id,
        assigneeId: leader,
      })
      return
    }
    this.update(t, { leaderId: leader, solo: false, status: 'distributing' })
    this.handoff(t, leader, squadId)
    this.dispatch(t, 'distribute', leader, false, note)
  }

  /** "Capri passou a tarefa para o líder", só quando a distribuição vai sair (não sem crédito). */
  private handoff(t: Live, leader: string, squadId: string): void {
    if (this.creditBlocked(leader)) return
    this.post(
      t,
      'system',
      systemPostText.handoffToLeader(
        this.name(leader),
        this.ctx.squadNames.get(squadId) ?? squadId,
      ),
      null,
    )
  }

  /** Reprovação (do líder ou do Verificar): de volta ao líder com a nota, ou Falhou no teto. */
  private rework(t: Live, note: string | null): void {
    if (t.reworks >= MAX_REWORKS) {
      // a nota da última reprova fica: o "Tentar de novo" abre a rodada seguinte com ela
      this.update(t, {
        status: 'failed',
        failureReason: reworksReason(t.reworks + 1),
        reworkNote: note,
      })
      this.post(
        t,
        'system',
        systemPostText.failedReworks(t.title, t.reworks + 1),
        null,
      )
      return
    }
    this.update(t, {
      reworks: t.reworks + 1,
      reworkNote: note,
      outcome: null,
      outcomeNote: null,
      attempts: 0,
    })
    this.startWork(t, note)
  }

  /** A mãe acompanha as filhas da rodada: falha com uma, mostra a pausa, fecha ou revisa. */
  private childrenPhase(t: Live): void {
    const kids = this.children(t)
    const failed = kids.find((k) => k.status === 'failed')
    if (failed !== undefined) {
      // a filha já postou a falha: a mãe só acompanha
      this.update(t, { status: 'failed', failureReason: failed.failureReason })
      return
    }
    let next: TaskStatus = 'working'
    if (kids.some((k) => k.status === 'paused_no_approval')) {
      next = 'paused_no_approval'
    } else if (kids.some((k) => k.status === 'paused_no_credit')) {
      next = 'paused_no_credit'
    } else if (kids.length > 0 && kids.every((k) => k.status === 'done')) {
      const leader = t.leaderId
      if (t.solo) {
        this.update(t, { status: 'done' })
      } else if (leader !== null) {
        this.update(t, { status: 'reviewing' })
        this.dispatch(t, 'review', leader, false)
      }
      return
    }
    if (next !== t.status) this.update(t, { status: next })
  }

  /**
   * Decide pela execução atual só quando ela terminou (e uma vez: o `update` limpa
   * `currentRunId`). Pedido bloqueante expirado pausa; falha ou cancelamento (o runner desligando
   * manda `cancelled`) contam como tentativa; concluída segue para `onCompleted`.
   */
  private onRun(t: Live, onCompleted: (run: MachineRun) => void): void {
    const run = t.currentRun
    if (run === null || ACTIVE_RUN.has(run.status)) return
    t.currentRun = null
    this.update(
      t,
      run.sessionId === null
        ? { currentRunId: null }
        : { currentRunId: null, sessionId: run.sessionId },
    )
    if (t.pausedApprovalId !== null) {
      this.update(t, { status: 'paused_no_approval', pendingRole: run.role })
      this.post(
        t,
        'system',
        systemPostText.pausedNoApproval(this.name(run.agentId)),
        null,
      )
      return
    }
    if (run.status !== 'completed') {
      this.fail(t, run)
      return
    }
    onCompleted(run)
  }

  /** Regra de falha: mais uma tentativa do mesmo papel (`--resume`), depois Falhou. */
  private fail(t: Live, run: MachineRun): void {
    if (t.attempts + 1 < MAX_TASK_ATTEMPTS) {
      this.update(t, {
        attempts: t.attempts + 1,
        outcome: null,
        outcomeNote: null,
      })
      this.dispatch(t, run.role, run.agentId, true)
      return
    }
    this.update(t, {
      status: 'failed',
      failureReason: run.error ?? NO_STEP_RESULT_REASON,
    })
    this.post(
      t,
      'system',
      systemPostText.failed(t.title, MAX_TASK_ATTEMPTS),
      null,
    )
  }

  private resumeCredit(t: Live, role: TaskRunRole): void {
    const agent =
      role === 'distribute' || role === 'review' ? t.leaderId : t.assigneeId
    if (agent === null || this.creditBlocked(agent)) return
    // subtarefa só volta com a mãe acompanhando as filhas (não falhou nem foi cancelada)
    if (t.parentId !== null && !this.motherOpen(t)) return
    this.update(t, { status: STATUS_OF_ROLE[role], pendingRole: null })
    // a distribuição pausada antes de sair nunca postou a passagem para o líder
    if (role === 'distribute' && t.attempts === 0 && t.squadId !== null) {
      this.handoff(t, agent, t.squadId)
    }
    this.dispatch(t, role, agent, true)
  }

  /** Despacha o papel para o agente; sem crédito, pausa com o papel pendente. */
  private dispatch(
    t: Live,
    role: TaskRunRole,
    agentId: string,
    resume: boolean,
    note: string | null = this.noteFor(t, role),
  ): void {
    if (this.creditBlocked(agentId)) {
      this.update(t, { status: 'paused_no_credit', pendingRole: role })
      return
    }
    this.actions.push({
      kind: 'dispatch',
      taskId: t.id,
      role,
      agentId,
      resume,
      note,
    })
  }

  private creditBlocked(agentId: string): boolean {
    return this.ctx.creditBlocked(this.ctx.agentSquad.get(agentId) ?? null)
  }

  /** A mãe da subtarefa acompanha as filhas: `working` ou só mostrando a pausa de uma filha. */
  private motherOpen(t: Live): boolean {
    const mother = this.top.find((p) => p.id === t.parentId)
    return mother !== undefined && this.inChildrenPhase(mother)
  }

  /** Orientação do passo: a nota da reprova para o líder, ou para quem faz sozinho. */
  private noteFor(t: Live, role: TaskRunRole): string | null {
    if (role === 'distribute') return t.reworkNote
    const mother = this.top.find((p) => p.id === t.parentId)
    return mother !== undefined && mother.solo ? mother.reworkNote : null
  }

  private inChildrenPhase(t: Live): boolean {
    return (
      t.status === 'working' ||
      ((t.status === 'paused_no_approval' || t.status === 'paused_no_credit') &&
        t.pendingRole === null)
    )
  }

  private children(t: Live): Live[] {
    return this.subs.filter((c) => c.parentId === t.id && c.round === t.reworks)
  }

  private deps(t: Live): Live[] {
    return this.top.filter((o) => t.dependsOn.includes(o.n))
  }

  private depsDone(t: Live): boolean {
    return t.dependsOn.every((n) =>
      this.top.some((o) => o.n === n && o.status === 'done'),
    )
  }

  private name(agentId: string): string {
    return this.ctx.agentNames.get(agentId) ?? agentId
  }

  private update(t: Live, patch: TaskPatch): void {
    let action = this.updates.get(t.id)
    if (action === undefined) {
      action = {
        kind: 'update',
        taskId: t.id,
        from: t.origin.status,
        runId: t.origin.currentRun?.id ?? null,
        patch: {},
        ...(this.joining ? { join: true as const } : {}),
      }
      this.updates.set(t.id, action)
      this.actions.push(action)
    }
    Object.assign(action.patch, patch)
    Object.assign(t, patch)
  }

  private post(
    t: Live,
    type: 'system' | 'report',
    text: string,
    authorAgentId: string | null,
  ): void {
    this.actions.push({ kind: 'post', taskId: t.id, type, text, authorAgentId })
  }
}
