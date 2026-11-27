'use client'

import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import type { ApprovalItem, ApprovalListView } from '@/lib/api/types'
import { listApprovals } from '@/services/approvals.service'

import { teamsQueryKey } from './use-teams'

/** O Sua vez se atualiza sozinho (o SSE fica para depois). */
export const APPROVALS_REFETCH_MS = 5_000

/** Todas as listas do Sua vez da empresa (de um projeto ou de todos). */
export const approvalsRootKey = (companyId: string) =>
  ['companies', companyId, 'approvals'] as const

export const approvalsQueryKey = (companyId: string, projectId?: string) =>
  [...approvalsRootKey(companyId), projectId ?? 'all'] as const

/** Algum pedido que estava na lista anterior virou `executed` (um agente foi contratado). */
const hiredSince = (before: ApprovalListView, after: ApprovalListView) =>
  after.items.some(
    (item) =>
      item.status === 'executed' &&
      before.items.some(
        (old) => old.id === item.id && old.status !== 'executed',
      ),
  )

/**
 * `GET /companies/:companyId/approvals` (com `projectId`, só daquele projeto).
 * Quando um pedido vira `executed`, a árvore da empresa (equipes) é pedida de
 * novo, para o agente contratado aparecer na barra lateral.
 */
export function useApprovals(
  companyId: string | undefined,
  projectId?: string,
) {
  const queryClient = useQueryClient()
  const queryKey = approvalsQueryKey(companyId ?? '', projectId)
  return useQuery({
    queryKey,
    queryFn: async () => {
      const before = queryClient.getQueryData<ApprovalListView>(queryKey)
      const view = await listApprovals(companyId as string, projectId)
      if (before && hiredSince(before, view)) {
        void queryClient.invalidateQueries({
          queryKey: teamsQueryKey(companyId as string),
        })
      }
      return view
    },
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
