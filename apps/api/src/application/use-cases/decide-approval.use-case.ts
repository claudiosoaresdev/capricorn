import { UNDO_WINDOW_MS } from '@capricorn/agents'
import { type AuditLog, AuthError } from '@capricorn/auth'
import { type PersonAbility, subject } from '@capricorn/authz'
import type { ApprovalRecord, ApprovalRepository } from '@capricorn/database'

import { ConflictError, GoneError, UnprocessableError } from '../errors.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { PermissionApprovalPayload } from '../services/agent-permissions.js'
import {
  APPROVAL_NOT_FOUND_MESSAGE,
  type ApprovalItem,
  type ApprovalItemDeps,
  loadApprovalItem,
} from './list-approvals.use-case.js'

export const ALREADY_DECIDED_MESSAGE = 'Outra pessoa já decidiu este pedido.'
export const APPROVAL_EXPIRED_MESSAGE = 'Este pedido expirou.'
export const ALWAYS_NOT_ALLOWED_MESSAGE = 'Este pedido não aceita Sempre para.'
export const ALWAYS_FORBIDDEN_MESSAGE = 'Só Dono ou Admin marca Sempre para.'

export interface DecideApprovalDeps extends ApprovalItemDeps {
  readonly approvals: Pick<
    ApprovalRepository,
    'findById' | 'transition' | 'listForCompany'
  >
  readonly audit: AuditLog
  readonly clock: ClockPort
}

export interface DecideApprovalInput {
  readonly ability: PersonAbility
  readonly userId: string
  readonly companyId: string
  readonly approvalId: string
  readonly decision: 'approve' | 'reject'
  /** Só na recusa (a rota limita a 500 caracteres); na aprovação é descartado. */
  readonly reason?: string | undefined
  /**
   * Só na aprovação de um pedido de permissão: "Sempre para {agente} neste projeto" (a exceção
   * é gravada quando a janela de desfazer acaba). Só Dono e Admin.
   */
  readonly always?: boolean | undefined
}

/**
 * Aprova ou recusa um pedido do Sua vez (spec 14.1). A decisão abre a janela de desfazer
 * (`UNDO_WINDOW_MS`); a execução fica para depois dela. A transição é condicional: entre duas
 * pessoas decidindo ao mesmo tempo, uma vence e a outra recebe 409. Pedido vencido vira
 * `expired` aqui mesmo (sem esperar o varredor) e responde 410.
 */
export class DecideApproval {
  constructor(private readonly deps: DecideApprovalDeps) {}

  async execute(input: DecideApprovalInput): Promise<ApprovalItem> {
    const record = await findDecidable(this.deps.approvals, input)
    const always = input.decision === 'approve' && input.always === true
    if (always && record.type !== 'permission') {
      throw new UnprocessableError(
        'always_not_allowed',
        ALWAYS_NOT_ALLOWED_MESSAGE,
      )
    }
    const canGrant = input.ability.can('create', 'PermissionException')
    if (always && !canGrant) {
      throw new AuthError('forbidden', ALWAYS_FORBIDDEN_MESSAGE)
    }
    const now = this.deps.clock.now()
    if (record.status === 'expired') {
      throw new GoneError('approval_expired', APPROVAL_EXPIRED_MESSAGE)
    }
    if (record.status === 'pending' && record.expiresAt <= now) {
      await expireApproval(this.deps, record.id)
      throw new GoneError('approval_expired', APPROVAL_EXPIRED_MESSAGE)
    }

    const decided = await this.deps.approvals.transition(
      record.id,
      ['pending'],
      {
        status: input.decision === 'approve' ? 'approved' : 'rejected',
        decidedByUserId: input.userId,
        decidedAt: now,
        undoUntil: new Date(now.getTime() + UNDO_WINDOW_MS),
        rejectReason:
          input.decision === 'reject' ? (input.reason ?? null) : null,
        // a aprovação de uma permissão grava se marcou "Sempre para" (e desmarca o que sobrou)
        ...(record.type === 'permission' &&
          input.decision === 'approve' && {
            payload: {
              ...(record.payload as PermissionApprovalPayload),
              always,
            },
          }),
      },
    )
    if (!decided) {
      throw new ConflictError(
        'approval_already_decided',
        ALREADY_DECIDED_MESSAGE,
      )
    }
    await this.deps.audit.record({
      companyId: record.companyId,
      actorType: 'person',
      actorId: input.userId,
      action:
        input.decision === 'approve'
          ? 'approval.approved'
          : 'approval.rejected',
      subjectType: 'ApprovalRequest',
      subjectId: record.id,
      outcome: 'success',
      metadata: { type: record.type, projectId: record.projectId },
    })
    return loadApprovalItem(this.deps, decided, canGrant)
  }
}

/**
 * O pedido, se é da empresa e do alcance da pessoa (Membro: só dos projetos dele). Fora disso,
 * 404 como se não existisse.
 */
async function findDecidable(
  approvals: Pick<ApprovalRepository, 'findById'>,
  input: DecideApprovalInput,
): Promise<ApprovalRecord> {
  const record = await approvals.findById(input.approvalId)
  if (
    !record ||
    record.companyId !== input.companyId ||
    input.ability.cannot(
      input.decision,
      subject('Approval', { projectId: record.projectId }),
    )
  ) {
    throw new AuthError('not_found', APPROVAL_NOT_FOUND_MESSAGE)
  }
  return record
}

/**
 * `pending` vencido → `expired`, auditado pelo sistema. Quem perde a corrida (o varredor ou
 * outra decisão expirou antes) não audita de novo. Devolve se esta chamada expirou o pedido.
 */
export async function expireApproval(
  deps: Pick<DecideApprovalDeps, 'audit'> & {
    approvals: Pick<ApprovalRepository, 'transition'>
  },
  approvalId: string,
): Promise<boolean> {
  const expired = await deps.approvals.transition(approvalId, ['pending'], {
    status: 'expired',
  })
  if (!expired) return false
  await deps.audit.record({
    companyId: expired.companyId,
    actorType: 'system',
    action: 'approval.expired',
    subjectType: 'ApprovalRequest',
    subjectId: expired.id,
    outcome: 'success',
    metadata: { type: expired.type, projectId: expired.projectId },
  })
  return true
}
