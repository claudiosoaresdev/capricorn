import { z } from 'zod'

import {
  type AgentProfileEvent,
  APPROVAL_TTL_MS,
  type ApprovalRequestedEvent,
  type ApprovalResolvedCommand,
  folderInspectionSchema,
  type HireProposal,
  hireProposalSchema,
  linkResultSchema,
  memoryProfileSchema,
  PERMISSION_DENIED_MESSAGE,
  type PermissionRequest,
  pickResultSchema,
  type RunEvent,
  type RunnerEvent,
  type RunnerReplyEvent,
  type RunnerRequestKind,
  type Sector,
} from '@capricorn/agents'
import type { AuditLog } from '@capricorn/auth'
import { RANK_DEFAULT_ACTIONS } from '@capricorn/authz'
import type {
  AgentRepository,
  AgentRoleRepository,
  AgentTransactionRepositories,
  ChatMessageStatusName,
  CloudCommandRepository,
  PermissionExceptionRepository,
  Prisma,
  ProjectRepository,
  ProjectRunnerRepository,
  RunnerRequestOutcome,
  RunnerRequestRepository,
  RunRecord,
  RunRepository,
  RunStatusName,
  TeamRepository,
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
  drawHireCandidate,
  type HireApprovalPayload,
} from '../services/hire-candidate.js'
import type { RunHub } from '../services/run-hub.js'
import { hireableRoleOrNull, tidyName } from './agent-roles.js'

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
 *   a pedido desconhecido, de outro runner ou vencido.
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
  readonly agentRoles: Pick<AgentRoleRepository, 'findById'>
  readonly teams: Pick<TeamRepository, 'listTree'>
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
    if (
      event.type === 'feed.post' ||
      event.type === 'task.subtasks' ||
      event.type === 'task.complete' ||
      event.type === 'plan.proposed'
    ) {
      // gravados com os planos e o feed (marco 5, Task 12): até lá, confirmados e ignorados
      return 'ignored'
    }
    const { runId, seq } = event.payload
    const run = await this.deps.runs.findById(runId)
    if (!run || !ACTIVE.includes(run.status)) return 'ignored'
    const owner = await this.deps.projectRunners.findByProject(run.projectId)
    if (owner?.runnerId !== runnerId) return 'ignored'

    let outcome: RecordOutcome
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
          await this.finish(tx, run.chatId, event.payload)
        }
        return 'applied'
      })
    } catch (error) {
      if (error instanceof SupersededFinish) return 'ignored'
      throw error
    }
    if (outcome === 'duplicate') return outcome
    this.deps.hub.publish(runId, event)
    return 'applied'
  }

  /**
   * Perfil da memória vindo da tool `update_profile` (spec 6.6): substitui o perfil inteiro do
   * agente (o último vale). Só se a execução existe, é desse agente e de um projeto deste
   * runner, e o perfil passa no schema; vale também para execução já terminada (o runner manda
   * antes do `run.finished`, mas a entrega pode chegar depois). Não mexe na execução nem vai
   * para quem acompanha o chat.
   */
  private async recordProfile(
    runnerId: string,
    event: AgentProfileEvent,
  ): Promise<RecordOutcome> {
    const { runId, agentId } = event.payload
    const profile = memoryProfileSchema.safeParse(event.payload.profile)
    if (!profile.success) return 'ignored'
    if (!(await this.runOfAgent(runnerId, runId, agentId))) return 'ignored'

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
      return tx.approvals.create({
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

  /** `chatId` nulo = execução de tarefa ou do feed: só termina a execução (o resto é da Task 12). */
  private async finish(
    tx: AgentTransactionRepositories,
    chatId: string | null,
    finished: Finished,
  ): Promise<void> {
    // update condicional: entre entregas repetidas ou concorrentes, só uma termina a execução
    const won = await tx.runs.transition(finished.runId, ACTIVE, {
      status: finished.status,
      error: finished.error ?? null,
      sessionId: finished.sessionId ?? null,
      costUsd: finished.costUsd,
      inputTokens: finished.inputTokens,
      outputTokens: finished.outputTokens,
      finishedAt: this.deps.clock.now(),
    })
    if (!won) throw new SupersededFinish()
    if (chatId === null) return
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
