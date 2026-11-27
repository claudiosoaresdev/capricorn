import { api } from '@/lib/api/client'
import type { ApprovalItem, ApprovalListView } from '@/lib/api/types'

/** Sua vez: `/companies/:companyId/approvals/*`. */

const approvalsPath = (companyId: string, rest = '') =>
  `/companies/${encodeURIComponent(companyId)}/approvals${rest}`

const approvalPath = (companyId: string, approvalId: string, action: string) =>
  approvalsPath(companyId, `/${encodeURIComponent(approvalId)}/${action}`)

/** Pendentes e os decididos nas últimas 24 h; sem projeto, todos ao alcance. */
export async function listApprovals(
  companyId: string,
  projectId?: string,
): Promise<ApprovalListView> {
  return (
    await api.get<ApprovalListView>(approvalsPath(companyId), {
      params: projectId ? { projectId } : {},
    })
  ).data
}

/**
 * Aprova (executa quando a janela de desfazer acaba). Erros da API: 409
 * `approval_already_decided`, 410 `approval_expired`.
 */
export async function approve(
  companyId: string,
  approvalId: string,
): Promise<ApprovalItem> {
  return (
    await api.post<{ approval: ApprovalItem }>(
      approvalPath(companyId, approvalId, 'approve'),
    )
  ).data.approval
}

/** Recusa, com motivo opcional (até 500 caracteres) que volta ao agente. */
export async function reject(
  companyId: string,
  approvalId: string,
  reason?: string,
): Promise<ApprovalItem> {
  return (
    await api.post<{ approval: ApprovalItem }>(
      approvalPath(companyId, approvalId, 'reject'),
      reason ? { reason } : {},
    )
  ).data.approval
}

/** Desfaz a aprovação dentro de 30 s; depois, 409 `approval_undo_closed`. */
export async function undo(
  companyId: string,
  approvalId: string,
): Promise<ApprovalItem> {
  return (
    await api.post<{ approval: ApprovalItem }>(
      approvalPath(companyId, approvalId, 'undo'),
    )
  ).data.approval
}
