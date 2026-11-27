'use client'

import { type QueryClient, useQuery } from '@tanstack/react-query'

import type { ApprovalItem, ApprovalListView } from '@/lib/api/types'
import { listApprovals } from '@/services/approvals.service'

/** O Sua vez se atualiza sozinho (o SSE fica para depois). */
export const APPROVALS_REFETCH_MS = 5_000

/** Todas as listas do Sua vez da empresa (de um projeto ou de todos). */
export const approvalsRootKey = (companyId: string) =>
  ['companies', companyId, 'approvals'] as const

export const approvalsQueryKey = (companyId: string, projectId?: string) =>
  [...approvalsRootKey(companyId), projectId ?? 'all'] as const

/** `GET /companies/:companyId/approvals` (com `projectId`, só daquele projeto). */
export function useApprovals(
  companyId: string | undefined,
  projectId?: string,
) {
  return useQuery({
    queryKey: approvalsQueryKey(companyId ?? '', projectId),
    queryFn: () => listApprovals(companyId as string, projectId),
    enabled: Boolean(companyId),
    refetchInterval: APPROVALS_REFETCH_MS,
  })
}

/**
 * Troca o pedido devolvido por decidir/desfazer em todas as listas da
 * empresa (a contagem de pendentes acompanha) e pede a lista de novo.
 */
export function replaceApproval(
  queryClient: QueryClient,
  companyId: string,
  approval: ApprovalItem,
) {
  queryClient.setQueriesData<ApprovalListView>(
    { queryKey: approvalsRootKey(companyId) },
    (view) => {
      if (!view) return view
      const items = view.items.map((item) =>
        item.id === approval.id ? approval : item,
      )
      return {
        items,
        pendingCount: items.filter((item) => item.status === 'pending').length,
      }
    },
  )
}
