import { type AuditLog, AuthError } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import type { ApprovalRepository } from '@capricorn/database'

import { ConflictError } from '../errors.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { PermissionApprovalPayload } from '../services/agent-permissions.js'
import {
  APPROVAL_NOT_FOUND_MESSAGE,
  type ApprovalItem,
  type ApprovalItemDeps,
  loadApprovalItem,
} from './list-approvals.use-case.js'

export const UNDO_CLOSED_MESSAGE = 'Não dá mais para desfazer.'

export interface UndoApprovalDeps extends ApprovalItemDeps {
  readonly approvals: Pick<
    ApprovalRepository,
    'findById' | 'transition' | 'listForCompany'
  >
  readonly audit: AuditLog
  readonly clock: ClockPort
}

export interface UndoApprovalInput {
  /** Para o item devolvido: se quem desfaz pode marcar "Sempre para". */
  readonly ability: PersonAbility
  readonly userId: string
  readonly companyId: string
  readonly approvalId: string
}

/**
 * Desfaz a própria decisão (aprovar ou recusar) dentro da janela de desfazer: o pedido volta a
 * `pending`, sem rastro da decisão (nem do "Sempre para" de uma permissão). Outra pessoa, janela fechada ou pedido já executado → 409
 * `approval_undo_closed`. A volta é condicional (status e quem decidiu): se o varredor executou
 * entre a leitura e a gravação, a execução vence.
 */
export class UndoApproval {
  constructor(private readonly deps: UndoApprovalDeps) {}

  async execute(input: UndoApprovalInput): Promise<ApprovalItem> {
    const record = await this.deps.approvals.findById(input.approvalId)
    if (!record || record.companyId !== input.companyId) {
      throw new AuthError('not_found', APPROVAL_NOT_FOUND_MESSAGE)
    }
    const now = this.deps.clock.now()
    const open =
      (record.status === 'approved' || record.status === 'rejected') &&
      record.decidedByUserId === input.userId &&
      record.undoUntil !== null &&
      now < record.undoUntil
    const undone = open
      ? await this.deps.approvals.transition(
          record.id,
          [record.status],
          {
            status: 'pending',
            decidedByUserId: null,
            decidedAt: null,
            undoUntil: null,
            rejectReason: null,
            ...(record.type === 'permission' && {
              payload: {
                ...(record.payload as PermissionApprovalPayload),
                always: false,
              },
            }),
          },
          // confere de novo na gravação: a janela e o aviso ao runner (o varredor pode ter
          // avisado a recusa entre a leitura e aqui; aí a recusa já valeu)
          {
            decidedByUserId: input.userId,
            undoUntilAfter: now,
            runnerNotNotified: true,
          },
        )
      : null
    if (!undone) {
      throw new ConflictError('approval_undo_closed', UNDO_CLOSED_MESSAGE)
    }
    await this.deps.audit.record({
      companyId: record.companyId,
      actorType: 'person',
      actorId: input.userId,
      action: 'approval.undone',
      subjectType: 'ApprovalRequest',
      subjectId: record.id,
      outcome: 'success',
      metadata: {
        type: record.type,
        projectId: record.projectId,
        from: record.status,
      },
    })
    return loadApprovalItem(
      this.deps,
      undone,
      input.ability.can('create', 'PermissionException'),
    )
  }
}
