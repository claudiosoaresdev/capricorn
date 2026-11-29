'use client'

import { useQuery } from '@tanstack/react-query'

import type { PlanView } from '@/lib/api/types'
import { listPlans } from '@/services/plans.service'

/** O painel e o cartão do plano se atualizam por consulta (sem SSE). */
export const PLANS_REFETCH_MS = 5_000

export const plansQueryKey = (companyId: string, projectId: string) =>
  ['companies', companyId, 'projects', projectId, 'plans'] as const

/** Plano que não muda mais sozinho. */
const TERMINAL = new Set(['completed', 'cancelled', 'replaced'])

/**
 * Consulta a cada 5 s só enquanto algum plano pode mudar (rascunho, rodando,
 * parado); sem planos ou com todos terminados, para. Quem sabe que um plano
 * pode ter nascido (o chat da Capri, ao enviar ou quando a resposta acaba)
 * pede a lista de novo.
 */
export const plansRefetchInterval = (plans: PlanView[] | undefined) =>
  plans?.some((plan) => !TERMINAL.has(plan.status)) ? PLANS_REFETCH_MS : false

/** `GET /companies/:companyId/projects/:projectId/plans`. */
export function usePlans(
  companyId: string | undefined,
  projectId: string | undefined,
) {
  return useQuery({
    queryKey: plansQueryKey(companyId ?? '', projectId ?? ''),
    queryFn: () => listPlans(companyId as string, projectId as string),
    enabled: Boolean(companyId && projectId),
    refetchInterval: (query) => plansRefetchInterval(query.state.data),
  })
}
