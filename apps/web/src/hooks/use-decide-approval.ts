'use client'

import { useMutation } from '@tanstack/react-query'

import { queryClient } from '@/lib/query-client'
import { approve, reject } from '@/services/approvals.service'

import { approvalsRootKey, replaceApproval } from './use-approvals'

export type ApprovalDecision =
  | { approvalId: string; decision: 'approve'; always?: boolean }
  | { approvalId: string; decision: 'reject'; reason?: string }

/**
 * Aprovar ou recusar um pedido do Sua vez. Sempre recarrega a lista: num 409
 * (outra pessoa decidiu) ou 410 (expirou) ela mostra o estado do servidor.
 */
export function useDecideApproval(companyId: string) {
  return useMutation({
    mutationFn: (input: ApprovalDecision) =>
      input.decision === 'approve'
        ? approve(companyId, input.approvalId, input.always)
        : reject(companyId, input.approvalId, input.reason),
    onSuccess: (approval) => replaceApproval(queryClient, companyId, approval),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: approvalsRootKey(companyId) }),
  })
}
