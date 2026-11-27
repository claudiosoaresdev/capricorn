import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { getSpending } from '@/services/spending.service'
import { createHookWrapper } from '@/testing/providers'
import { spendingView } from '@/testing/spending-fixtures'

import {
  SPENDING_REFETCH_MS,
  spendingAlert,
  spendingQueryKey,
  useSpending,
} from './use-spending'

vi.mock('@/services/spending.service', () => ({ getSpending: vi.fn() }))
const get = vi.mocked(getSpending)

describe('useSpending', () => {
  it('busca os gastos do mês e se atualiza sozinho', async () => {
    get.mockResolvedValue(spendingView())
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useSpending('c1'), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(spendingView()))
    expect(get).toHaveBeenCalledWith('c1')
    expect(spendingQueryKey('c1')).toEqual(['companies', 'c1', 'spending'])
    const query = queryClient
      .getQueryCache()
      .find({ queryKey: spendingQueryKey('c1') })
    expect(
      (query?.options as { refetchInterval?: number }).refetchInterval,
    ).toBe(SPENDING_REFETCH_MS)
  })

  it('sem empresa não busca', () => {
    get.mockReset()
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useSpending(undefined), { wrapper })
    expect(result.current.fetchStatus).toBe('idle')
    expect(get).not.toHaveBeenCalled()
  })
})

describe('spendingAlert', () => {
  const squad = spendingView().squads[0]!

  it('sem dados ou tudo em dia: nenhum aviso', () => {
    expect(spendingAlert(undefined)).toBeNull()
    expect(
      spendingAlert(spendingView({ squads: [{ ...squad, state: 'ok' }] })),
    ).toBeNull()
  })

  it('empresa ou squad em 80%: atenção', () => {
    expect(spendingAlert(spendingView())).toBe('warning')
    const company = { ...spendingView().company, state: 'warning' as const }
    expect(spendingAlert(spendingView({ company, squads: [] }))).toBe('warning')
  })

  it('qualquer um em 100% ganha do 80%', () => {
    const squads = [squad, { ...squad, id: 's9', state: 'exhausted' as const }]
    expect(spendingAlert(spendingView({ squads }))).toBe('exhausted')
    const company = { ...spendingView().company, state: 'exhausted' as const }
    expect(spendingAlert(spendingView({ company }))).toBe('exhausted')
  })
})
