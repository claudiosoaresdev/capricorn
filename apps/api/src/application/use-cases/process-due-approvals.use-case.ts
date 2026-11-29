import {
  APPROVAL_EXPIRED_MESSAGE,
  type ApprovalResolvedCommand,
  defaultModelFor,
  type HireProposal,
  nameKey,
  type RunCancelCommand,
  type Sector,
  type TaskStatus,
} from '@capricorn/agents'
import type { AuditLog } from '@capricorn/auth'
import {
  type AgentRepository,
  type AgentRoleRepository,
  type AgentTransactionRepositories,
  type ApprovalRecord,
  type ApprovalRepository,
  NameTakenError,
  type PermissionExceptionRecord,
  type ProjectRunnerRepository,
  type Rank as PrismaRank,
  type RunRecord,
  type RunRepository,
  SquadNameTakenError,
  type TeamRepository,
} from '@capricorn/database'

import type { AgentRepositories } from '../ports/outbound/agent-repositories.port.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import type { RandomPort } from '../ports/outbound/random.port.js'
import type { PermissionApprovalPayload } from '../services/agent-permissions.js'
import {
  drawHireCandidate,
  type HireApprovalPayload,
} from '../services/hire-candidate.js'
import type { RunHub } from '../services/run-hub.js'
import {
  hireableRoleOrNull,
  RESERVED_NAME_KEYS,
  tidyName,
} from './agent-roles.js'
import { expireApproval } from './decide-approval.use-case.js'

/** Tentativas de nome quando o banco recusa o sorteado (outra contratação levou antes). */
const NAME_ATTEMPTS = 3

const NOT_EXECUTABLE = 'Este tipo de pedido ainda não é executado.'
const ROLE_GONE = 'A função deste pedido não existe mais.'
const SQUAD_GONE = 'O squad deste pedido não existe mais.'
const NO_FREE_NAME = 'Não achei um nome livre para o novo agente.'
const HIRE_FAILED = 'Algo deu errado ao contratar. Peça de novo.'
/** O que a tool do runner responde ao modelo numa recusa sem motivo. */
export const PERMISSION_REJECTED_MESSAGE = 'Pedido recusado.'
const squadNameTaken = (name: string) => `Já existe um squad chamado ${name}.`

export interface ProcessDueApprovalsDeps {
  readonly approvals: Pick<
    ApprovalRepository,
    'listDue' | 'transition' | 'findById'
  >
  readonly agents: Pick<AgentRepository, 'listNameKeys' | 'hire' | 'findDetail'>
  readonly agentRoles: Pick<AgentRoleRepository, 'findById'>
  readonly teams: Pick<TeamRepository, 'listTree'>
  /** A decisão de um pedido de permissão vai para o runner da execução que espera. */
  readonly runs: Pick<RunRepository, 'findById'>
  readonly projectRunners: Pick<ProjectRunnerRepository, 'findByProject'>
  /**
   * Executar, marcar o aviso, pôr o comando na fila e gravar a exceção juntos: um aviso só por
   * pedido e nenhuma exceção perdida.
   */
  readonly transaction: AgentRepositories['transaction']
  readonly hub: Pick<RunHub, 'send'>
  readonly audit: AuditLog
  readonly clock: ClockPort
  readonly ids: IdGeneratorPort
  readonly random: RandomPort
}

export interface ProcessDueApprovalsResult {
  expired: number
  executed: number
  failed: number
}

/** O comando já na fila (`approval.resolved` ou `run.cancel`) e o runner que o recebe. */
type Delivery = {
  runnerId: string
  command: ApprovalResolvedCommand | RunCancelCommand
}

/** Falha esperada da execução, com o motivo que a tela mostra. */
class ExecutionFailure extends Error {}

/** Outra rodada (ou uma decisão) chegou antes: a transação inteira volta. */
class LostRace extends Error {}

/** Status da tarefa enquanto uma execução dela roda. */
const RUNNING_TASK_STATUSES: readonly TaskStatus[] = [
  'distributing',
  'working',
  'reviewing',
]

/** Execução de tarefa de plano que ainda espera a decisão (`running`). */
const isWaitingTaskRun = (
  run: RunRecord | null,
): run is RunRecord & { taskId: string } =>
  run?.status === 'running' && run.taskId !== null

/** Classe e mensagem do erro inesperado, para a auditoria. */
const describeError = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error)

/**
 * O que o varredor do Sua vez faz a cada rodada: expira os `pending` vencidos, executa os
 * `approved` cuja janela de desfazer acabou e avisa o runner das permissões recusadas (fora da
 * janela) ou expiradas.
 *
 * Permissão aprovada: `executed`, o `approval.resolved` `allow` na fila (e na hora, se o runner
 * está ligado) e, com "Sempre para", a exceção no rank de hoje do agente. Recusada → `deny` com
 * o motivo; expirada → `deny` "O pedido expirou.". Pedido de uma tarefa de plano cuja execução
 * ainda espera (`running`) não recebe `deny` (decisão 7b): na mesma transação o pedido expira, a
 * tarefa guarda `pausedApprovalId` e a execução recebe `run.cancel`; o varredor dos planos pausa
 * a tarefa em "Sem aprovação" quando ela terminar. Marcar o aviso e enfileirar o comando são
 * uma transação só, condicional: o runner recebe uma decisão por pedido. Execução que já não
 * está `running` (falhou, foi cancelada ou terminou) só registra: nenhum comando reabre nada.
 *
 * Contratação: A execução primeiro marca `executed` (transição
 * condicional: duas rodadas ao mesmo tempo não contratam duas vezes), depois contrata como o
 * sistema (`hiredByUserId` nulo, recruta). Nome do candidato já usado → sorteia outro. Squad
 * novo cujo nome já é de um squad da equipe do setor (outro pedido aprovado o criou antes) →
 * contrata nele. Função ou squad que sumiu, ou squad novo com nome de squad de outro setor →
 * `failed` com o motivo. Erro inesperado também vira `failed`, e a rodada termina e o relança
 * (o varredor põe no log).
 */
export class ProcessDueApprovals {
  constructor(private readonly deps: ProcessDueApprovalsDeps) {}

  async execute(): Promise<ProcessDueApprovalsResult> {
    const now = this.deps.clock.now()
    const due = await this.deps.approvals.listDue(now)
    const result: ProcessDueApprovalsResult = {
      expired: 0,
      executed: 0,
      failed: 0,
    }
    for (const id of due.expired) {
      if (await this.expireOne(id, now)) result.expired++
    }
    const unexpected: unknown[] = []
    for (const id of due.toExecute) {
      const outcome = await this.executeOne(id, now, unexpected)
      if (outcome) result[outcome]++
    }
    for (const id of due.toNotify) await this.notifyOne(id, now)
    if (unexpected.length === 1) throw unexpected[0]
    if (unexpected.length > 1) {
      throw new AggregateError(unexpected, 'falhas inesperadas ao contratar')
    }
    return result
  }

  /** Expira o pedido vencido; o de uma tarefa de plano que ainda espera pausa a tarefa. */
  private async expireOne(id: string, now: Date): Promise<boolean> {
    const record = await this.deps.approvals.findById(id)
    const run =
      record?.type === 'permission'
        ? await this.deps.runs.findById(
            (record.payload as PermissionApprovalPayload).runId,
          )
        : null
    if (!isWaitingTaskRun(run)) return expireApproval(this.deps, id)
    const paused = await this.pauseTask(record!, run, now, true)
    if (paused) {
      await this.deps.audit.record({
        companyId: record!.companyId,
        actorType: 'system',
        action: 'approval.expired',
        subjectType: 'ApprovalRequest',
        subjectId: id,
        outcome: 'success',
        metadata: {
          type: record!.type,
          projectId: record!.projectId,
          taskId: run.taskId,
        },
      })
    }
    return paused
  }

  /**
   * Pedido expirado de uma tarefa de plano, numa transação só (tudo ou nada): expira o pedido (se
   * `expire`), marca o aviso ao runner (nenhum `deny` depois), grava `pausedApprovalId` na tarefa
   * que ainda roda esta execução e põe o `run.cancel` na fila; com o runner ligado, manda na hora.
   * Execução que já terminou `completed` não pausa nada (o passo acabou). `false` se outra rodada
   * (ou uma decisão) chegou antes: nada fica gravado.
   */
  private async pauseTask(
    record: ApprovalRecord,
    run: RunRecord & { taskId: string },
    now: Date,
    expire: boolean,
  ): Promise<boolean> {
    const owner = await this.deps.projectRunners.findByProject(run.projectId)
    let delivery: Delivery | undefined
    try {
      delivery = await this.deps.transaction(async (tx) => {
        if (
          expire &&
          !(await tx.approvals.transition(record.id, ['pending'], {
            status: 'expired',
          }))
        ) {
          throw new LostRace()
        }
        if (!(await tx.approvals.markRunnerNotified(record.id, now))) {
          throw new LostRace()
        }
        // terminou entre a leitura e agora: concluída não pausa nem cancela
        const current = (await tx.runs.findById(run.id))!
        if (current.status === 'completed') return undefined
        await tx.plans.updateTask(
          run.taskId,
          { pausedApprovalId: record.id },
          { status: RUNNING_TASK_STATUSES, currentRunId: run.id },
        )
        if (!owner) return undefined
        const command: RunCancelCommand = {
          id: this.deps.ids.next(),
          type: 'run.cancel',
          payload: { type: 'run.cancel', runId: run.id },
        }
        await tx.cloudCommands.enqueue({
          id: command.id,
          runnerId: owner.runnerId,
          type: command.type,
          payload: command.payload,
          createdAt: now,
        })
        return { runnerId: owner.runnerId, command }
      })
    } catch (error) {
      if (error instanceof LostRace) return false
      throw error
    }
    if (delivery) this.send(delivery)
    return true
  }

  /** `null`: outra rodada (ou um desfazer) chegou antes. Erro inesperado vai para `unexpected`. */
  private async executeOne(
    id: string,
    now: Date,
    unexpected: unknown[],
  ): Promise<'executed' | 'failed' | null> {
    const record = await this.deps.approvals.findById(id)
    if (record?.type === 'permission') {
      return this.executePermission(record, now)
    }
    const claimed = await this.deps.approvals.transition(
      id,
      ['approved'],
      { status: 'executed', executedAt: now },
      { undoUntilBefore: now },
    )
    if (!claimed) return null
    let hired: { id: string; squadId: string; roleId: string }
    try {
      hired = await this.hire(claimed, now)
    } catch (error) {
      const expected = error instanceof ExecutionFailure
      const reason = expected ? error.message : HIRE_FAILED
      await this.deps.approvals.transition(id, ['executed'], {
        status: 'failed',
        failureReason: reason,
      })
      await this.deps.audit.record({
        companyId: claimed.companyId,
        actorType: 'system',
        action: 'approval.failed',
        subjectType: 'ApprovalRequest',
        subjectId: id,
        outcome: 'success',
        metadata: {
          type: claimed.type,
          projectId: claimed.projectId,
          reason,
          ...(expected ? {} : { error: describeError(error) }),
        },
      })
      if (!expected) unexpected.push(error)
      return 'failed'
    }
    await this.deps.approvals.transition(id, ['executed'], {
      resultAgentId: hired.id,
    })
    await this.deps.audit.record({
      companyId: claimed.companyId,
      actorType: 'system',
      action: 'agent.hired',
      subjectType: 'Agent',
      subjectId: hired.id,
      outcome: 'success',
      metadata: {
        approvalId: id,
        approvedBy: claimed.decidedByUserId,
        roleId: hired.roleId,
        squadId: hired.squadId,
      },
    })
    return 'executed'
  }

  /** Permissão aprovada fora da janela: `executed` e o `allow` ao runner na mesma transação. */
  private async executePermission(
    record: ApprovalRecord,
    now: Date,
  ): Promise<'executed' | null> {
    const { runId } = record.payload as PermissionApprovalPayload
    const runnerId = await this.runnerWaiting(
      await this.deps.runs.findById(runId),
    )
    // o rank de hoje, para a exceção do "Sempre para" (agente que sumiu não ganha exceção)
    const agent = await this.deps.agents.findDetail(record.requestedByAgentId)
    const done = await this.deps.transaction(async (tx) => {
      // outra rodada (ou um desfazer) chegou antes: nada
      const claimed = await tx.approvals.transition(
        record.id,
        ['approved'],
        { status: 'executed', executedAt: now },
        { undoUntilBefore: now },
      )
      if (!claimed) return null
      const delivery = await this.enqueueResolution(tx, claimed, runnerId, {
        decision: 'allow',
        message: null,
        now,
      })
      // o payload relido na transição: o "Sempre para" que valeu quando a janela fechou
      const always =
        (claimed.payload as PermissionApprovalPayload).always === true
      const exception =
        always && agent
          ? await this.grantException(tx, claimed, agent, now)
          : null
      return { claimed, delivery, exception }
    })
    if (!done) return null
    if (done.delivery) this.send(done.delivery)
    if (done.exception) {
      await this.auditException(done.claimed, done.exception)
    }
    return 'executed'
  }

  /** Permissão recusada (fora da janela) ou expirada: o `deny` ao runner, uma vez. */
  private async notifyOne(id: string, now: Date): Promise<void> {
    const record = await this.deps.approvals.findById(id)
    if (!record) return
    const { runId } = record.payload as PermissionApprovalPayload
    const run = await this.deps.runs.findById(runId)
    // expirado por uma decisão tardia, numa tarefa de plano que ainda espera: pausa, sem `deny`
    if (record.status === 'expired' && isWaitingTaskRun(run)) {
      await this.pauseTask(record, run, now, false)
      return
    }
    const runnerId = await this.runnerWaiting(run)
    const message =
      record.status === 'expired'
        ? APPROVAL_EXPIRED_MESSAGE
        : (record.rejectReason ?? PERMISSION_REJECTED_MESSAGE)
    const delivery = await this.deps.transaction((tx) =>
      this.enqueueResolution(tx, record, runnerId, {
        decision: 'deny',
        message,
        now,
      }),
    )
    if (delivery) this.send(delivery)
  }

  /** Entrega na hora; com o runner desligado, o comando espera na fila até ele voltar. */
  private send(delivery: Delivery): void {
    this.deps.hub.send(delivery.runnerId, delivery.command)
  }

  /** O runner do projeto da execução, se ela ainda espera (`running`); senão `null`. */
  private async runnerWaiting(run: RunRecord | null): Promise<string | null> {
    if (run?.status !== 'running') return null
    const owner = await this.deps.projectRunners.findByProject(run.projectId)
    return owner?.runnerId ?? null
  }

  /**
   * Marca o aviso ao runner e, se a execução ainda espera, põe o `approval.resolved` na fila.
   * Já avisado → `null` (o runner não recebe duas decisões); sem runner que espere, só marca.
   */
  private async enqueueResolution(
    tx: AgentTransactionRepositories,
    record: ApprovalRecord,
    runnerId: string | null,
    resolution: {
      decision: 'allow' | 'deny'
      message: string | null
      now: Date
    },
  ): Promise<Delivery | null> {
    const { now, ...decision } = resolution
    const first = await tx.approvals.markRunnerNotified(record.id, now)
    if (!first || runnerId === null) return null
    const { runId, requestKey } = record.payload as PermissionApprovalPayload
    const command: ApprovalResolvedCommand = {
      id: this.deps.ids.next(),
      type: 'approval.resolved',
      payload: {
        type: 'approval.resolved',
        approvalId: record.id,
        runId,
        requestKey,
        ...decision,
      },
    }
    await tx.cloudCommands.enqueue({
      id: command.id,
      runnerId,
      type: command.type,
      payload: command.payload,
      createdAt: now,
    })
    return { runnerId, command }
  }

  /**
   * "Sempre para {agente} neste projeto": a exceção da ação no rank de hoje do agente, concedida
   * por quem aprovou, na mesma transação da execução. Já existe uma ativa para a mesma ação →
   * nada (sem duplicar).
   */
  private async grantException(
    tx: AgentTransactionRepositories,
    record: ApprovalRecord,
    agent: { id: string; rank: string },
    now: Date,
  ): Promise<PermissionExceptionRecord | null> {
    const { action } = record.payload as PermissionApprovalPayload
    const active = await tx.permissionExceptions.listActive(
      agent.id,
      record.projectId,
    )
    if (active.some((exception) => exception.action === action)) return null
    return tx.permissionExceptions.create({
      agentId: agent.id,
      projectId: record.projectId,
      action,
      // aprovado sempre tem quem decidiu
      grantedById: record.decidedByUserId!,
      grantedAtRank: agent.rank.toUpperCase() as PrismaRank,
      createdAt: now,
    })
  }

  private async auditException(
    record: ApprovalRecord,
    exception: PermissionExceptionRecord,
  ): Promise<void> {
    await this.deps.audit.record({
      companyId: record.companyId,
      actorType: 'system',
      action: 'permission.exception_granted',
      subjectType: 'AgentPermissionException',
      subjectId: exception.id,
      outcome: 'success',
      metadata: {
        approvalId: record.id,
        agentId: exception.agentId,
        projectId: exception.projectId,
        action: exception.action,
        grantedBy: exception.grantedById,
      },
    })
  }

  private async hire(
    record: ApprovalRecord,
    now: Date,
  ): Promise<{ id: string; squadId: string; roleId: string }> {
    if (record.type !== 'hire') throw new ExecutionFailure(NOT_EXECUTABLE)
    const {
      proposal,
      candidate,
      role: asked,
    } = record.payload as HireApprovalPayload
    const { companyId } = record
    const role = await hireableRoleOrNull(
      this.deps.agentRoles,
      companyId,
      asked.id,
    )
    if (!role) throw new ExecutionFailure(ROLE_GONE)
    let squad = await this.squadOf(companyId, role.sector, proposal.squad)
    const taken = new Set([
      ...RESERVED_NAME_KEYS,
      ...(await this.deps.agents.listNameKeys(companyId)),
    ])
    const modelId = defaultModelFor('recruit')
    let name = tidyName(candidate.name)
    for (let attempt = 1; ; attempt++) {
      if (taken.has(nameKey(name))) {
        name = drawHireCandidate(taken, this.deps.random, role).name
      }
      try {
        const hired = await this.deps.agents.hire({
          id: this.deps.ids.next(),
          companyId,
          name,
          iconFace: candidate.iconFace,
          iconScheme: candidate.iconScheme,
          sector: role.sector,
          roleId: role.id,
          personality: candidate.personality,
          modelId,
          workModelId: modelId,
          hiredByUserId: null,
          hiredAt: now,
          squad,
        })
        return { id: hired.id, squadId: hired.squadId, roleId: role.id }
      } catch (error) {
        if (error instanceof SquadNameTakenError) {
          // outro pedido criou o squad entre a leitura e a gravação: entra nele (ou falha)
          squad = await this.squadOf(companyId, role.sector, proposal.squad)
          if ('newName' in squad) {
            throw new ExecutionFailure(squadNameTaken(squad.newName))
          }
          continue
        }
        if (!(error instanceof NameTakenError)) throw error
        if (attempt === NAME_ATTEMPTS) throw new ExecutionFailure(NO_FREE_NAME)
        taken.add(nameKey(name))
      }
    }
  }

  /**
   * O squad do pedido, se ainda é da equipe do setor da função. Squad novo: o da equipe do setor
   * que já tem esse nome (dois pedidos aprovados para o mesmo squad novo), senão o novo; nome de
   * squad de outro setor → falha. O nome compara como a chave única do banco (`tidyName`).
   */
  private async squadOf(
    companyId: string,
    sector: Sector,
    squad: HireProposal['squad'],
  ): Promise<{ id: string } | { newName: string }> {
    const tree = await this.deps.teams.listTree(companyId)
    const team = tree.find((t) => t.sector === sector)
    if ('newName' in squad) {
      const newName = tidyName(squad.newName)
      const own = team?.squads.find((s) => tidyName(s.name) === newName)
      if (own) return { id: own.id }
      const elsewhere = tree.some((t) =>
        t.squads.some((s) => tidyName(s.name) === newName),
      )
      if (elsewhere) throw new ExecutionFailure(squadNameTaken(newName))
      return { newName }
    }
    if (!team?.squads.some((s) => s.id === squad.id)) {
      throw new ExecutionFailure(SQUAD_GONE)
    }
    return { id: squad.id }
  }
}
