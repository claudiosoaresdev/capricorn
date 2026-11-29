import { z } from 'zod'

import {
  type AgentProfileEvent,
  APPROVAL_TTL_MS,
  type ApprovalRequestedEvent,
  type ApprovalResolvedCommand,
  type FeedPostEvent,
  folderInspectionSchema,
  type HireProposal,
  hireProposalSchema,
  linkResultSchema,
  memoryProfileSchema,
  PERMISSION_DENIED_MESSAGE,
  type PermissionRequest,
  pickResultSchema,
  type PlanProposedEvent,
  type RunEvent,
  type RunnerEvent,
  type RunnerReplyEvent,
  type RunnerRequestKind,
  type Sector,
  slugForPlan,
  type TaskCompleteEvent,
  type TaskRunRole,
  type TaskSubtasksEvent,
} from '@capricorn/agents'
import type { AuditLog } from '@capricorn/auth'
import { RANK_DEFAULT_ACTIONS } from '@capricorn/authz'
import {
  type AgentRepository,
  type AgentRoleRepository,
  type AgentTransactionRepositories,
  type ChatMessageStatusName,
  type ChatRepository,
  type CloudCommandRepository,
  type PermissionExceptionRepository,
  PlanDraftConflictError,
  type PlanRepository,
  PlanSlugTakenError,
  type Prisma,
  type ProjectRepository,
  type ProjectRunnerRepository,
  type RunnerRequestOutcome,
  type RunnerRequestRepository,
  type RunRecord,
  type RunRepository,
  type RunStatusName,
  type TeamRepository,
} from '@capricorn/database'

import type { AgentRepositories } from '../ports/outbound/agent-repositories.port.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import type { RandomPort } from '../ports/outbound/random.port.js'
import {
  type PermissionApprovalPayload,
  permissionsFor,
} from '../services/agent-permissions.js'
import {
  permissionPostText,
  systemPostText,
  threadOfTask,
} from '../services/feed-posts.js'
import {
  drawHireCandidate,
  type HireApprovalPayload,
} from '../services/hire-candidate.js'
import { draftTasks } from '../services/plan-draft.js'
import type { RunHub } from '../services/run-hub.js'
import { CAPRI_ROLE_ID } from './agent-detail.js'
import { hireableRoleOrNull, tidyName } from './agent-roles.js'
import { loadTeamViews, type TeamView } from './team-view.js'

/** Eventos que o runner manda depois do `runner.hello`. */
export type RecordableRunnerEvent = Exclude<
  RunnerEvent,
  { type: 'runner.hello' }
>

/**
 * - `applied`: gravado e aplicado (e publicado no `RunHub`).
 * - `duplicate`: o `id` já tinha chegado; nada muda.
 * - `ignored`: execução desconhecida, de projeto de outro runner ou já terminada; ou um
 *   `agent.profile` / `approval.requested` recusado (execução de outro agente ou runner, fora
 *   do schema, agente sem a ação `hire`, função ou squad que não valem); ou um `runner.reply`
 *   a pedido desconhecido, de outro runner ou vencido; ou um `plan.proposed`, `feed.post`,
 *   `task.subtasks` ou `task.complete` que não bate com a execução, a tarefa ou os squads de
 *   agora (ver cada método).
 *
 * Nos três casos o gateway confirma (`ack`): o runner para de reenviar.
 */
export type RecordOutcome = 'applied' | 'duplicate' | 'ignored'

export interface RecordRunnerEventDeps {
  readonly runs: Pick<RunRepository, 'findById'>
  readonly projectRunners: Pick<
    ProjectRunnerRepository,
    'findByProject' | 'deleteByProject'
  >
  /** Pedidos ao runner (escolher pasta, ler pasta, ligar projeto) que o `runner.reply` conclui. */
  readonly runnerRequests: Pick<
    RunnerRequestRepository,
    'findById' | 'complete'
  >
  /** Gravar o evento e aplicá-lo (execução e mensagens) é uma unidade só. */
  readonly transaction: AgentRepositories['transaction']
  readonly cloudCommands: Pick<CloudCommandRepository, 'ack'>
  /** `send`: a resposta da política a um pedido de permissão que já não pede a Sua vez. */
  readonly hub: Pick<RunHub, 'publish' | 'send'>
  readonly clock: ClockPort
  /** O `id` do `approval.resolved` que a política manda. */
  readonly ids: IdGeneratorPort
  /** Para o pedido de contratação: o rank de quem pede e os nomes já usados na empresa. */
  readonly agents: Pick<AgentRepository, 'findDetail' | 'listNameKeys'>
  /** `listByCompany`: o líder efetivo de cada squad (funções próprias da empresa também lideram). */
  readonly agentRoles: Pick<AgentRoleRepository, 'findById' | 'listByCompany'>
  readonly teams: Pick<TeamRepository, 'listTree'>
  /** O chat da execução da Capri: quem conversa com ela é quem cria o rascunho do plano. */
  readonly chats: Pick<ChatRepository, 'findById'>
  /** Slugs usados no projeto e a tarefa de cada execução (o resto é gravado na transação). */
  readonly plans: Pick<PlanRepository, 'listSlugs' | 'findTaskByRun'>
  /** Sorteio do candidato do pedido de contratação. */
  readonly random: RandomPort
  /** Para o pedido de permissão: a matriz do projeto e as exceções do agente, agora. */
  readonly projects: Pick<ProjectRepository, 'findRankPolicies'>
  readonly permissionExceptions: Pick<
    PermissionExceptionRepository,
    'listActive'
  >
  readonly audit: AuditLog
}

const ACTIVE: readonly RunStatusName[] = ['queued', 'running']
/**
 * `seq` do `agent.profile` e do `approval.requested` gravados em `RunEvent` só para descartar o
 * reenvio pelo `id`: ficam fora do acompanhamento do chat, que lê `seq > after` com `after >= -1`.
 */
const OFF_STREAM_SEQ = -1
const CANCELLED_TEXT = 'Execução cancelada.'
/** Tentativas de gravar o rascunho quando o slug ou o rascunho do chat mudou no meio. */
export const MAX_DRAFT_ATTEMPTS = 3
/** Papéis cuja execução fecha a tarefa com `complete_task`. */
const COMPLETING_ROLES: ReadonlySet<TaskRunRole | null> = new Set([
  'review',
  'verify',
  'document',
])
const INVALID_REPLY_MESSAGE = 'O runner respondeu num formato inesperado.'

/** O `data` de um `runner.reply` com `ok: true`, conforme o `kind` do pedido. */
const REPLY_SCHEMAS: Record<RunnerRequestKind, z.ZodType> = {
  pick: pickResultSchema,
  inspect: folderInspectionSchema,
  link: linkResultSchema,
}

const linkPayloadSchema = z.object({ projectId: z.string() })

type Finished = Extract<RunEvent, { type: 'run.finished' }>['payload']

/** Outro `run.finished` (id diferente) já terminou a execução: desfaz a gravação deste. */
class SupersededFinish extends Error {}

/** O evento deixou de valer no meio da transação: desfaz o que foi gravado e confirma (`ignored`). */
class IgnoredEvent extends Error {}

/**
 * Evento de um runner conectado. Idempotente pelo `id` do envelope; só vale para execuções de
 * projetos atendidos por este runner e ainda não terminadas — um runner que caiu e rodou de
 * novo um `chat.message` reenviado manda um `run.*` novo para uma execução já terminada, e
 * isso é ignorado (o chat termina com uma mensagem só).
 *
 * Um `run.started` (id novo) para uma execução já em andamento é um recomeço: o runner caiu
 * no meio e rodou de novo do `seq` 0. Os eventos gravados da tentativa anterior são apagados
 * na mesma transação e o `run.started` é publicado — quem acompanha zera o que montou.
 */
export class RecordRunnerEvent {
  constructor(private readonly deps: RecordRunnerEventDeps) {}

  async execute(
    runnerId: string,
    event: RecordableRunnerEvent,
  ): Promise<RecordOutcome> {
    if (event.type === 'ack') {
      await this.deps.cloudCommands.ack(
        runnerId,
        event.payload.id,
        this.deps.clock.now(),
      )
      return 'applied'
    }
    if (event.type === 'agent.profile') {
      return this.recordProfile(runnerId, event)
    }
    if (event.type === 'approval.requested') {
      return event.payload.kind === 'permission'
        ? this.recordPermissionRequest(runnerId, event, event.payload.request)
        : this.recordApprovalRequest(runnerId, event)
    }
    if (event.type === 'runner.reply') {
      return this.recordReply(runnerId, event)
    }
    if (event.type === 'plan.proposed') {
      return this.recordPlanProposal(runnerId, event)
    }
    if (event.type === 'feed.post') return this.recordFeedPost(runnerId, event)
    if (event.type === 'task.subtasks') {
      return this.recordSubtasks(runnerId, event)
    }
    if (event.type === 'task.complete') {
      return this.recordCompletion(runnerId, event)
    }
    const { runId, seq } = event.payload
    const run = await this.deps.runs.findById(runId)
    if (!run || !ACTIVE.includes(run.status)) return 'ignored'
    const owner = await this.deps.projectRunners.findByProject(run.projectId)
    if (owner?.runnerId !== runnerId) return 'ignored'

    let outcome: RecordOutcome
    /** Pedidos de permissão que a execução terminada deixou pendentes (expiram junto). */
    let superseded: string[] = []
    try {
      // tudo ou nada: se algo falhar depois do insert, o evento some junto e o reenvio do
      // runner (mesmo id) aplica de novo, em vez de cair como repetido
      outcome = await this.deps.transaction(async (tx) => {
        const inserted = await tx.runEvents.insertIgnoringDuplicate({
          id: event.id,
          runId,
          seq,
          type: event.type,
          payload: event.payload,
        })
        if (!inserted) return 'duplicate'
        if (event.type === 'run.started') {
          const began = await tx.runs.transition(runId, ['queued'], {
            status: 'running',
          })
          // já estava em andamento: o runner caiu e rodou de novo (seq volta a 0) — o que
          // ficou gravado da tentativa anterior sai, para não misturar dois streams
          if (!began) await tx.runEvents.deleteByRun(runId, event.id)
          await tx.chatMessages.updateStatusByRun(runId, 'person', 'delivered')
        } else if (event.type === 'run.finished') {
          superseded = await this.finish(tx, run.chatId, event.payload)
        }
        return 'applied'
      })
    } catch (error) {
      if (error instanceof SupersededFinish) return 'ignored'
      throw error
    }
    if (outcome === 'duplicate') return outcome
    for (const approvalId of superseded) {
      await this.deps.audit.record({
        companyId: run.companyId,
        actorType: 'system',
        action: 'approval.expired',
        subjectType: 'ApprovalRequest',
        subjectId: approvalId,
        outcome: 'success',
        metadata: { type: 'permission', projectId: run.projectId, runId },
      })
    }
    this.deps.hub.publish(runId, event)
    return 'applied'
  }

  /**
   * Perfil da memória vindo da tool `update_profile` (spec 6.6): substitui o perfil inteiro do
   * agente (o último vale). Só se a execução existe, é desse agente, de um projeto deste
   * runner e ainda não terminou (o runner manda antes do `run.finished` e o outbox entrega em
   * ordem: perfil de execução terminada é reenvio de um runner que rodou de novo), e o perfil
   * passa no schema. Não mexe na execução nem vai para quem acompanha o chat.
   */
  private async recordProfile(
    runnerId: string,
    event: AgentProfileEvent,
  ): Promise<RecordOutcome> {
    const { runId, agentId } = event.payload
    const profile = memoryProfileSchema.safeParse(event.payload.profile)
    if (!profile.success) return 'ignored'
    if (!(await this.activeRun(runnerId, runId, agentId))) return 'ignored'

    return this.deps.transaction(async (tx) => {
      // reenvio de um perfil antigo (o ack se perdeu) não volta o perfil para trás
      const inserted = await tx.runEvents.insertIgnoringDuplicate({
        id: event.id,
        runId,
        seq: OFF_STREAM_SEQ,
        type: event.type,
        payload: { ...event.payload, profile: profile.data },
      })
      if (!inserted) return 'duplicate'
      await tx.agents.updateMemoryProfile(
        agentId,
        profile.data,
        this.deps.clock.now(),
      )
      return 'applied'
    })
  }

  /**
   * Pedido de contratação da tool `propose_hire` (Sua vez): só se a execução existe, é desse
   * agente e de um projeto deste runner (como o perfil), o rank do agente tem a ação `hire`, o
   * pedido passa no schema, a função é contratável e o squad é da equipe do setor dela (ou um
   * nome novo livre). Nasce `pending`, opcional, no projeto da execução, com o candidato
   * sorteado agora (nome livre na empresa). Não mexe na execução nem vai para o chat.
   */
  private async recordApprovalRequest(
    runnerId: string,
    event: ApprovalRequestedEvent,
  ): Promise<RecordOutcome> {
    const { runId, agentId } = event.payload
    const parsed = hireProposalSchema.safeParse(event.payload.request)
    if (!parsed.success) return 'ignored'
    const proposal = parsed.data
    const run = await this.runOfAgent(runnerId, runId, agentId)
    if (!run) return 'ignored'
    const agent = await this.deps.agents.findDetail(agentId)
    if (!agent || !RANK_DEFAULT_ACTIONS[agent.rank].includes('hire')) {
      return 'ignored'
    }
    const role = await hireableRoleOrNull(
      this.deps.agentRoles,
      run.companyId,
      proposal.roleId,
    )
    if (!role) return 'ignored'
    const squadName = await this.squadNameOf(
      run.companyId,
      role.sector,
      proposal.squad,
    )
    if (squadName === null) return 'ignored'

    const taken = new Set(await this.deps.agents.listNameKeys(run.companyId))
    const payload: HireApprovalPayload = {
      proposal,
      candidate: drawHireCandidate(taken, this.deps.random, role),
      role: { id: role.id, title: role.title, sector: role.sector },
      squadName,
    }
    const now = this.deps.clock.now()
    const created = await this.deps.transaction(async (tx) => {
      // o reenvio (o ack se perdeu) cai aqui como repetido: um pedido só
      const inserted = await tx.runEvents.insertIgnoringDuplicate({
        id: event.id,
        runId,
        seq: OFF_STREAM_SEQ,
        type: event.type,
        payload: { ...event.payload, request: proposal },
      })
      if (!inserted) return null
      return tx.approvals.create({
        companyId: run.companyId,
        projectId: run.projectId,
        type: 'hire',
        requestedByAgentId: agentId,
        runId,
        payload,
        optional: true,
        createdAt: now,
        expiresAt: new Date(now.getTime() + APPROVAL_TTL_MS),
      })
    })
    if (!created) return 'duplicate'
    await this.deps.audit.record({
      companyId: run.companyId,
      actorType: 'agent',
      actorId: agentId,
      action: 'approval.requested',
      subjectType: 'ApprovalRequest',
      subjectId: created.id,
      outcome: 'success',
      metadata: { type: 'hire', roleId: role.id, runId },
    })
    return 'applied'
  }

  /**
   * Pedido de permissão da tool que o `claude -p` consulta (Sua vez): só se a execução existe,
   * é desse agente e de um projeto deste runner (como o de contratação), com a execução em
   * andamento. Se a ação pede a Sua vez agora (rank, matriz do projeto e exceções de hoje),
   * nasce `pending`, obrigatório, com o pedido e a execução no payload. Se já é `allow` ou
   * `deny` (o runner perguntou com um nível velho, p.ex. depois de um "Sempre para"), nenhum
   * pedido abre: a política responde na hora com um `approval.resolved` sem `approvalId`. O
   * reenvio com o mesmo `requestKey` (mesmo em outro envelope) é repetido: um pedido (ou uma
   * resposta) só.
   */
  private async recordPermissionRequest(
    runnerId: string,
    event: ApprovalRequestedEvent,
    request: PermissionRequest,
  ): Promise<RecordOutcome> {
    const { runId, agentId } = event.payload
    const run = await this.runOfAgent(runnerId, runId, agentId)
    // só a execução em andamento espera a resposta da tool
    if (run?.status !== 'running') return 'ignored'
    const agent = await this.deps.agents.findDetail(agentId)
    if (!agent) return 'ignored'
    const permissions = await permissionsFor(this.deps, {
      agentId,
      rank: agent.rank,
      projectId: run.projectId,
    })
    const level = permissions[request.action]
    if (level !== 'ask') {
      return this.resolveByPolicy(runnerId, event, request, level)
    }

    const payload: PermissionApprovalPayload = { ...request, runId }
    const now = this.deps.clock.now()
    const created = await this.deps.transaction(async (tx) => {
      if (!(await this.firstPermissionRequest(tx, event, request))) return null
      const approval = await tx.approvals.create({
        companyId: run.companyId,
        projectId: run.projectId,
        type: 'permission',
        requestedByAgentId: agentId,
        runId,
        payload,
        optional: false,
        createdAt: now,
        expiresAt: new Date(now.getTime() + APPROVAL_TTL_MS),
      })
      // execução de tarefa: o pedido aparece na thread, com o link para a Sua vez
      const threadId =
        run.taskId === null ? null : await this.threadOfRun(tx, run)
      if (threadId !== null) {
        await tx.feed.createPost({
          threadId,
          type: 'approval',
          authorKind: 'agent',
          authorAgentId: agentId,
          text: permissionPostText(agent.name, request),
          approvalId: approval.id,
          runId,
          eventId: `approval:${approval.id}`,
        })
      }
      return approval
    })
    if (!created) return 'duplicate'
    await this.deps.audit.record({
      companyId: run.companyId,
      actorType: 'agent',
      actorId: agentId,
      action: 'approval.requested',
      subjectType: 'ApprovalRequest',
      subjectId: created.id,
      outcome: 'success',
      metadata: { type: 'permission', action: request.action, runId },
    })
    return 'applied'
  }

  /**
   * A política de agora já decide o pedido: põe o `approval.resolved` (sem `approvalId`) na fila
   * do runner e entrega na hora. `deny` leva a mensagem de sem permissão; `allow`, nenhuma.
   */
  private async resolveByPolicy(
    runnerId: string,
    event: ApprovalRequestedEvent,
    request: PermissionRequest,
    decision: 'allow' | 'deny',
  ): Promise<RecordOutcome> {
    const command: ApprovalResolvedCommand = {
      id: this.deps.ids.next(),
      type: 'approval.resolved',
      payload: {
        type: 'approval.resolved',
        approvalId: null,
        runId: event.payload.runId,
        requestKey: request.requestKey,
        decision,
        message: decision === 'deny' ? PERMISSION_DENIED_MESSAGE : null,
      },
    }
    const queued = await this.deps.transaction(async (tx) => {
      if (!(await this.firstPermissionRequest(tx, event, request))) return false
      await tx.cloudCommands.enqueue({
        id: command.id,
        runnerId,
        type: command.type,
        payload: command.payload,
        createdAt: this.deps.clock.now(),
      })
      return true
    })
    if (!queued) return 'duplicate'
    this.deps.hub.send(runnerId, command)
    return 'applied'
  }

  /**
   * Grava o pedido de permissão para descartar o reenvio: pelo `requestKey`, não pelo envelope
   * (o mesmo pedido em outro envelope é repetido). `false` se já tinha chegado.
   */
  private firstPermissionRequest(
    tx: AgentTransactionRepositories,
    event: ApprovalRequestedEvent,
    request: PermissionRequest,
  ): Promise<boolean> {
    const { runId } = event.payload
    return tx.runEvents.insertIgnoringDuplicate({
      id: `permission:${runId}:${request.requestKey}`,
      runId,
      seq: OFF_STREAM_SEQ,
      type: event.type,
      payload: { ...event.payload, request },
    })
  }

  /**
   * Resposta do runner a um pedido (`folder.pick`, `folder.inspect`, `project.link`): só vale
   * para pedido deste runner, ainda `pending` e no prazo. O `data` passa pelo schema do `kind`
   * (fora dele, o pedido termina `failed` com `invalid_reply`). Pedido já concluído conta como
   * reenvio (`duplicate`). Um `project.link` que falhou desliga o projeto do runner: ele fica
   * sem computador em vez de apontar para uma pasta que o runner não gravou.
   */
  private async recordReply(
    runnerId: string,
    event: RunnerReplyEvent,
  ): Promise<RecordOutcome> {
    const reply = event.payload
    const request = await this.deps.runnerRequests.findById(reply.requestId)
    if (request?.runnerId !== runnerId) return 'ignored'
    if (request.status !== 'pending') return 'duplicate'
    const now = this.deps.clock.now()
    if (request.expiresAt <= now) return 'ignored'

    const completed = await this.deps.runnerRequests.complete(
      request.id,
      runnerId,
      replyOutcome(request.kind as RunnerRequestKind, reply),
      now,
    )
    // outra entrega concluiu o pedido entre a leitura e a gravação
    if (!completed) return 'duplicate'
    if (request.kind === 'link' && !reply.ok) {
      const { projectId } = linkPayloadSchema.parse(request.payload)
      await this.deps.projectRunners.deleteByProject(projectId)
    }
    return 'applied'
  }

  /**
   * A execução ainda não terminada (`queued`/`running`) de um projeto deste runner e, com
   * `agentId`, desse agente; senão `null`. Eventos de execução já terminada (o runner caiu e
   * rodou de novo um comando reenviado) não gravam nada.
   */
  private async activeRun(
    runnerId: string,
    runId: string,
    agentId?: string,
  ): Promise<RunRecord | null> {
    const run = await this.deps.runs.findById(runId)
    if (!run || !ACTIVE.includes(run.status)) return null
    if (agentId !== undefined && run.agentId !== agentId) return null
    const owner = await this.deps.projectRunners.findByProject(run.projectId)
    return owner?.runnerId === runnerId ? run : null
  }

  /**
   * Grava o evento sem `seq` (fora do acompanhamento do chat) só para descartar o reenvio pelo
   * `id` do envelope. `false` se já tinha chegado.
   */
  private firstDelivery(
    tx: AgentTransactionRepositories,
    event: PlanProposedEvent | TaskSubtasksEvent | TaskCompleteEvent,
  ): Promise<boolean> {
    return tx.runEvents.insertIgnoringDuplicate({
      id: event.id,
      runId: event.payload.runId,
      seq: OFF_STREAM_SEQ,
      type: event.type,
      payload: event.payload,
    })
  }

  /** Grava na transação; `IgnoredEvent` lançado no meio desfaz tudo e vira `ignored`. */
  private async inTransaction(
    work: (tx: AgentTransactionRepositories) => Promise<RecordOutcome>,
  ): Promise<RecordOutcome> {
    try {
      return await this.deps.transaction(work)
    } catch (error) {
      if (error instanceof IgnoredEvent) return 'ignored'
      throw error
    }
  }

  /**
   * A thread onde a execução fala: a dela (`reply` na Geral ou numa thread) ou a da tarefa de
   * cima da tarefa dela (criada se faltar). `null` se a tarefa ou o plano sumiram.
   */
  private async threadOfRun(
    tx: AgentTransactionRepositories,
    run: RunRecord,
  ): Promise<string | null> {
    if (run.threadId !== null) return run.threadId
    const task = await tx.plans.findTaskByRun(run.id)
    if (!task) return null
    return (await threadOfTask(tx, task))?.id ?? null
  }

  /**
   * Rascunho do plano da tool `propose_plan` (spec "Capri planeja"): só de execução de chat da
   * Capri, ainda não terminada, num projeto deste runner. Os squads das tarefas precisam ser da
   * empresa agora; algum de fora → `ignored` e auditoria `plan.rejected` com o motivo. O
   * rascunho (`createDraft`) substitui o anterior do mesmo chat e ganha as tarefas `verify` e
   * `document` (ver `draftTasks`); quem cria é a pessoa do chat. Slug ocupado ou outro rascunho
   * do chat gravado no meio (`PlanSlugTakenError` / `PlanDraftConflictError`): tenta de novo com
   * slug novo, até `MAX_DRAFT_ATTEMPTS`; depois, `ignored` (nada gravado).
   */
  private async recordPlanProposal(
    runnerId: string,
    event: PlanProposedEvent,
  ): Promise<RecordOutcome> {
    const { runId, agentId, plan } = event.payload
    const run = await this.activeRun(runnerId, runId, agentId)
    if (run?.chatId == null) return 'ignored'
    const agent = await this.deps.agents.findDetail(agentId)
    if (agent?.roleId !== CAPRI_ROLE_ID) return 'ignored'
    const chat = await this.deps.chats.findById(run.chatId)
    if (!chat) return 'ignored'

    const tree = await this.deps.teams.listTree(run.companyId)
    const known = new Set(tree.flatMap((t) => t.squads.map((s) => s.id)))
    const outside = [
      ...new Set(
        plan.tasks.map((t) => t.squadId).filter((id) => !known.has(id)),
      ),
    ]
    if (outside.length > 0) {
      await this.deps.audit.record({
        companyId: run.companyId,
        actorType: 'agent',
        actorId: agentId,
        action: 'plan.rejected',
        subjectType: 'Run',
        subjectId: runId,
        outcome: 'denied',
        metadata: { runId, reason: 'squad_outside_company', squadIds: outside },
      })
      return 'ignored'
    }

    for (let attempt = 1; ; attempt++) {
      const slug = slugForPlan(
        plan.title,
        await this.deps.plans.listSlugs(run.projectId),
      )
      try {
        const created = await this.deps.transaction(async (tx) => {
          if (!(await this.firstDelivery(tx, event))) return null
          return tx.plans.createDraft({
            companyId: run.companyId,
            projectId: run.projectId,
            chatId: chat.id,
            proposedByRunId: runId,
            slug,
            title: plan.title,
            summary: plan.summary,
            estimateUsd: plan.estimateUsd,
            estimateMinutes: plan.estimateMinutes,
            createdByUserId: chat.userId,
            tasks: draftTasks(plan, slug),
          })
        })
        if (!created) return 'duplicate'
        await this.deps.audit.record({
          companyId: run.companyId,
          actorType: 'agent',
          actorId: agentId,
          action: 'plan.proposed',
          subjectType: 'Plan',
          subjectId: created.id,
          outcome: 'success',
          metadata: { runId, slug, tasks: plan.tasks.length + 2 },
        })
        return 'applied'
      } catch (error) {
        if (
          !(error instanceof PlanSlugTakenError) &&
          !(error instanceof PlanDraftConflictError)
        ) {
          throw error
        }
        if (attempt === MAX_DRAFT_ATTEMPTS) return 'ignored'
      }
    }
  }

  /**
   * Post do agente (`feed_post`) na thread da execução: só de execução com tarefa ou thread,
   * desse agente, ainda não terminada. Idempotente pelo `eventId` do post. `help_request`:
   * - squad da empresa com líder efetivo que não é o autor → `FeedMention` para o líder (vira
   *   orientação, Task 16);
   * - squad da empresa sem líder (ou liderado pelo próprio autor) → só o post;
   * - squad que não é da empresa (outra empresa ou inexistente) → fica um post `message` comum,
   *   sem `targetSquadId` (não expõe nem aponta para squad de fora).
   */
  private async recordFeedPost(
    runnerId: string,
    event: FeedPostEvent,
  ): Promise<RecordOutcome> {
    const { runId, agentId, kind, text, targetSquadId } = event.payload
    const run = await this.activeRun(runnerId, runId, agentId)
    if (!run || (run.taskId === null && run.threadId === null)) {
      return 'ignored'
    }
    const target =
      kind === 'help_request' && targetSquadId !== null
        ? findSquad(
            await loadTeamViews(this.deps, run.companyId),
            targetSquadId,
          )
        : null
    const help = kind === 'help_request' && target !== null
    const leaderId = target?.leader?.id ?? null

    return this.inTransaction(async (tx) => {
      const threadId = await this.threadOfRun(tx, run)
      if (threadId === null) throw new IgnoredEvent()
      const post = await tx.feed.createPost({
        threadId,
        type: help || kind !== 'help_request' ? kind : 'message',
        authorKind: 'agent',
        authorAgentId: agentId,
        text,
        targetSquadId: help ? target.id : null,
        runId,
        eventId: event.id,
      })
      if (!post) return 'duplicate'
      // a resposta numa thread (`reply`) nunca vira orientação: nada de resposta puxando resposta
      if (
        help &&
        run.taskRole !== 'reply' &&
        leaderId !== null &&
        leaderId !== agentId
      ) {
        await tx.feed.createMentions([
          {
            postId: post.id,
            threadId,
            projectId: run.projectId,
            agentId: leaderId,
          },
        ])
      }
      return 'applied'
    })
  }

  /**
   * Subtarefas do líder (`assign_subtasks`): só da execução `currentRunId` da tarefa da execução,
   * com a tarefa em `distributing`; quem faz cada uma precisa estar no squad da tarefa agora
   * (algum de fora → `ignored`). Cria as subtarefas (`pending`, rodada = reprovas da mãe) e um
   * post `handoff` do sistema por subtarefa na thread da tarefa. Uma rodada só: outra chamada
   * na mesma rodada → `ignored`. A mãe continua `distributing` (a máquina do plano avança).
   */
  private async recordSubtasks(
    runnerId: string,
    event: TaskSubtasksEvent,
  ): Promise<RecordOutcome> {
    const { runId, taskId, subtasks } = event.payload
    const run = await this.activeRun(runnerId, runId)
    if (run?.taskId !== taskId) return 'ignored'
    const task = await this.deps.plans.findTaskByRun(runId)
    if (task?.status !== 'distributing' || task.currentRunId !== runId) {
      return 'ignored'
    }
    const teams = await loadTeamViews(this.deps, run.companyId)
    const leader = agentNameIn(teams, run.agentId)
    const squad = findSquad(teams, task.squadId)
    if (leader === undefined || !squad) return 'ignored'
    const assigned: {
      title: string
      detail: string
      assigneeId: string
      name: string
    }[] = []
    for (const subtask of subtasks) {
      const member = squad.agents.find((a) => a.id === subtask.assigneeId)
      if (!member) return 'ignored'
      assigned.push({ ...subtask, name: member.name })
    }

    return this.inTransaction(async (tx) => {
      if (!(await this.firstDelivery(tx, event))) return 'duplicate'
      // a tarefa pode ter mudado depois da leitura (plano cancelado, outra execução): confere e
      // segura a linha (update com guarda) antes de gravar; a outra rodada concorrente espera
      const still = await tx.plans.updateTask(
        task.id,
        { status: 'distributing' },
        { status: ['distributing'], currentRunId: runId },
      )
      if (!still) throw new IgnoredEvent()
      const thread = await threadOfTask(tx, task)
      if (!thread) throw new IgnoredEvent()
      const tasks = (await tx.plans.listByProject(run.projectId)).flatMap(
        (plan) => plan.tasks,
      )
      if (
        tasks.some((t) => t.parentId === task.id && t.round === task.reworks)
      ) {
        throw new IgnoredEvent()
      }
      const created = await tx.plans.createSubtasks(
        task.id,
        assigned.map(({ title, detail, assigneeId }) => ({
          title,
          detail,
          assigneeId,
        })),
      )
      for (const [i, subtask] of created.entries()) {
        await tx.feed.createPost({
          threadId: thread.id,
          type: 'handoff',
          authorKind: 'system',
          text: systemPostText.handoffSubtask(
            leader,
            subtask.title,
            assigned[i]!.name,
          ),
          runId,
          eventId: `${event.id}:${subtask.id}`,
        })
      }
      return 'applied'
    })
  }

  /**
   * Fecho da etapa (`complete_task`): só da execução `review`/`verify`/`document` que ainda é a
   * `currentRunId` da tarefa dela. Grava `outcome` e `outcomeNote`; o resto é da máquina do plano.
   */
  private async recordCompletion(
    runnerId: string,
    event: TaskCompleteEvent,
  ): Promise<RecordOutcome> {
    const { runId, taskId, outcome, note } = event.payload
    const run = await this.activeRun(runnerId, runId)
    if (run?.taskId !== taskId || !COMPLETING_ROLES.has(run.taskRole)) {
      return 'ignored'
    }
    return this.inTransaction(async (tx) => {
      if (!(await this.firstDelivery(tx, event))) return 'duplicate'
      const updated = await tx.plans.updateTask(
        taskId,
        { outcome, outcomeNote: note },
        { currentRunId: runId },
      )
      if (!updated) throw new IgnoredEvent()
      return 'applied'
    })
  }

  /** A execução, se é do agente e de um projeto atendido por este runner; senão `null`. */
  private async runOfAgent(
    runnerId: string,
    runId: string,
    agentId: string,
  ): Promise<RunRecord | null> {
    const run = await this.deps.runs.findById(runId)
    if (run?.agentId !== agentId) return null
    const owner = await this.deps.projectRunners.findByProject(run.projectId)
    return owner?.runnerId === runnerId ? run : null
  }

  /**
   * Nome do squad do pedido: o existente, se é da equipe do setor da função; o novo, se nenhum
   * squad da empresa já usa esse nome. Senão, `null`.
   */
  private async squadNameOf(
    companyId: string,
    sector: Sector,
    squad: HireProposal['squad'],
  ): Promise<string | null> {
    const tree = await this.deps.teams.listTree(companyId)
    if ('id' in squad) {
      const team = tree.find((t) => t.sector === sector)
      return team?.squads.find((s) => s.id === squad.id)?.name ?? null
    }
    const name = tidyName(squad.newName)
    const taken = tree.some((t) => t.squads.some((s) => s.name === name))
    return taken ? null : name
  }

  /**
   * Termina a execução com o texto final em `resultText`. `chatId` nulo = execução de tarefa ou
   * do feed: não há mensagem de chat; o que a execução muda na tarefa e no feed é da máquina do
   * plano (`AdvancePlans`) e das respostas do feed, que leem a execução terminada.
   *
   * Os pedidos de permissão da execução ainda pendentes expiram na mesma transação (ninguém mais
   * espera por eles): saem da Sua vez e do contador, e aprovar depois dá 410. Os já decididos
   * (inclusive dentro do Desfazer) ficam como estão. Devolve os ids expirados.
   */
  private async finish(
    tx: AgentTransactionRepositories,
    chatId: string | null,
    finished: Finished,
  ): Promise<string[]> {
    // update condicional: entre entregas repetidas ou concorrentes, só uma termina a execução
    const won = await tx.runs.transition(finished.runId, ACTIVE, {
      status: finished.status,
      error: finished.error ?? null,
      sessionId: finished.sessionId ?? null,
      resultText: finished.text,
      costUsd: finished.costUsd,
      inputTokens: finished.inputTokens,
      outputTokens: finished.outputTokens,
      finishedAt: this.deps.clock.now(),
    })
    if (!won) throw new SupersededFinish()
    const superseded = await tx.approvals.expirePendingOfRun(
      finished.runId,
      this.deps.clock.now(),
    )
    if (chatId === null) return superseded
    const status: ChatMessageStatusName =
      finished.status === 'completed' ? 'done' : 'failed'
    await tx.chatMessages.create({
      chatId,
      role: 'agent',
      text: agentText(finished),
      status,
      runId: finished.runId,
    })
    await tx.chatMessages.updateStatusByRun(finished.runId, 'person', status)
    return superseded
  }
}

function replyOutcome(
  kind: RunnerRequestKind,
  reply: RunnerReplyEvent['payload'],
): RunnerRequestOutcome {
  if (!reply.ok) {
    return {
      status: 'failed',
      errorCode: reply.code,
      errorMessage: reply.message,
    }
  }
  const parsed = REPLY_SCHEMAS[kind].safeParse(reply.data)
  if (!parsed.success) {
    return {
      status: 'failed',
      errorCode: 'invalid_reply',
      errorMessage: INVALID_REPLY_MESSAGE,
    }
  }
  // os schemas de resultado só produzem JSON (objetos, textos, números, booleanos e null)
  return { status: 'done', result: parsed.data as Prisma.InputJsonValue }
}

function agentText(finished: Finished): string {
  if (finished.text !== '') return finished.text
  if (finished.status === 'cancelled') return CANCELLED_TEXT
  return finished.error ?? ''
}

function findSquad(
  teams: readonly TeamView[],
  squadId: string | null,
): TeamView['squads'][number] | null {
  return teams.flatMap((t) => t.squads).find((s) => s.id === squadId) ?? null
}

function agentNameIn(
  teams: readonly TeamView[],
  agentId: string,
): string | undefined {
  return teams
    .flatMap((t) => t.squads.flatMap((s) => s.agents))
    .find((a) => a.id === agentId)?.name
}
