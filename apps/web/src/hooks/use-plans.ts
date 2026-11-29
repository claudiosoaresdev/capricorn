'use client'

import { useQuery } from '@tanstack/react-query'

import { listPlans } from '@/services/plans.service'

/** O painel e o cartão do plano se atualizam por consulta (sem SSE). */
export const PLANS_REFETCH_MS = 5_000

export const plansQueryKey = (companyId: string, projectId: string) =>
  ['companies', companyId, 'projects', projectId, 'plans'] as const

/** `GET /companies/:companyId/projects/:projectId/plans`, a cada 5 s. */
export function usePlans(
  companyId: string | undefined,
  projectId: string | undefined,
) {
  return useQuery({
    queryKey: plansQueryKey(companyId ?? '', projectId ?? ''),
    queryFn: () => listPlans(companyId as string, projectId as string),
    enabled: Boolean(companyId && projectId),
    refetchInterval: PLANS_REFETCH_MS,
  })
}
