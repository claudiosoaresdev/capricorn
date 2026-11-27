'use client'

import { useQuery } from '@tanstack/react-query'

import type { SpendingView } from '@/lib/api/types'
import { getSpending } from '@/services/spending.service'

/** O gasto muda com as execuções; a tela e o menu conferem de tempos em tempos. */
export const SPENDING_REFETCH_MS = 30_000

export const spendingQueryKey = (companyId: string) =>
  ['companies', companyId, 'spending'] as const

/** `GET /companies/:companyId/spending`: os limites do mês da empresa e dos squads. */
export function useSpending(companyId: string | undefined) {
  return useQuery({
    queryKey: spendingQueryKey(companyId ?? ''),
    queryFn: () => getSpending(companyId as string),
    enabled: Boolean(companyId),
    refetchInterval: SPENDING_REFETCH_MS,
  })
}

/**
 * O aviso do menu: algum limite (empresa ou squad) em 100% → `exhausted`
 * ("Sem crédito"); senão algum em 80% → `warning` ("Atenção"); senão nada.
 */
export function spendingAlert(
  view: SpendingView | undefined,
): 'warning' | 'exhausted' | null {
  if (!view) return null
  const states = [view.company.state, ...view.squads.map((s) => s.state)]
  if (states.includes('exhausted')) return 'exhausted'
  if (states.includes('warning')) return 'warning'
  return null
}
