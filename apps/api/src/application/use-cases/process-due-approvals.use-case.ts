import {
  defaultModelFor,
  type HireProposal,
  nameKey,
  type Sector,
} from '@capricorn/agents'
import type { AuditLog } from '@capricorn/auth'
import {
  type AgentRepository,
  type AgentRoleRepository,
  type ApprovalRecord,
  type ApprovalRepository,
  NameTakenError,
  SquadNameTakenError,
  type TeamRepository,
} from '@capricorn/database'

import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import type { RandomPort } from '../ports/outbound/random.port.js'
import {
  drawHireCandidate,
  type HireApprovalPayload,
} from '../services/hire-candidate.js'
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
const squadNameTaken = (name: string) => `Já existe um squad chamado ${name}.`

export interface ProcessDueApprovalsDeps {
  readonly approvals: Pick<ApprovalRepository, 'listDue' | 'transition'>
  readonly agents: Pick<AgentRepository, 'listNameKeys' | 'hire'>
  readonly agentRoles: Pick<AgentRoleRepository, 'findById'>
  readonly teams: Pick<TeamRepository, 'listTree'>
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

/** Falha esperada da execução, com o motivo que a tela mostra. */
class ExecutionFailure extends Error {}

/** Classe e mensagem do erro inesperado, para a auditoria. */
const describeError = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error)

/**
 * O que o varredor do Sua vez faz a cada rodada: expira os `pending` vencidos e executa os
 * `approved` cuja janela de desfazer acabou. A execução primeiro marca `executed` (transição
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
      if (await expireApproval(this.deps, id)) result.expired++
    }
    const unexpected: unknown[] = []
    for (const id of due.toExecute) {
      const outcome = await this.executeOne(id, now, unexpected)
      if (outcome) result[outcome]++
    }
    if (unexpected.length === 1) throw unexpected[0]
    if (unexpected.length > 1) {
      throw new AggregateError(unexpected, 'falhas inesperadas ao contratar')
    }
    return result
  }

  /** `null`: outra rodada (ou um desfazer) chegou antes. Erro inesperado vai para `unexpected`. */
  private async executeOne(
    id: string,
    now: Date,
    unexpected: unknown[],
  ): Promise<'executed' | 'failed' | null> {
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
