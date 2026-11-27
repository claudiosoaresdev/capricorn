'use client'

import { useMutation } from '@tanstack/react-query'

import { queryClient } from '@/lib/query-client'
import { undo } from '@/services/approvals.service'

import { approvalsRootKey, replaceApproval } from './use-approvals'

/**
 * Desfazer a aprovação (dentro de 30 s): o pedido volta a pendente. Depois
 * disso a API responde 409 `approval_undo_closed`; a lista recarrega igual.
 */
export function useUndoApproval(companyId: string) {
  return useMutation({
    mutationFn: (approvalId: string) => undo(companyId, approvalId),
    onSuccess: (approval) => replaceApproval(queryClient, companyId, approval),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: approvalsRootKey(companyId) }),
  })
}
