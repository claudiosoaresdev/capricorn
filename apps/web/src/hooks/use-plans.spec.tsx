import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { listPlans } from '@/services/plans.service'
import { planView } from '@/testing/plan-fixtures'
import { createHookWrapper } from '@/testing/providers'

import { PLANS_REFETCH_MS, plansRefetchInterval, usePlans } from './use-plans'

vi.mock('@/services/plans.service', () => ({ listPlans: vi.fn() }))

describe('usePlans', () => {
  beforeEach(() => vi.mocked(listPlans).mockReset())
  afterEach(() => vi.useRealTimers())

  it('lista os planos do projeto', async () => {
    vi.mocked(listPlans).mockResolvedValue([planView()])
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => usePlans('c1', 'p1'), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual([planView()]))
    expect(listPlans).toHaveBeenCalledWith('c1', 'p1')
  })

  it('consulta a cada 5 s com plano aberto e para quando todos terminaram', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.mocked(listPlans)
      .mockResolvedValueOnce([planView({ status: 'running' })])
      .mockResolvedValue([planView({ status: 'completed' })])
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => usePlans('c1', 'p1'), { wrapper })
    await waitFor(() =>
      expect(result.current.data?.[0]?.status).toBe('running'),
    )
    await vi.advanceTimersByTimeAsync(PLANS_REFETCH_MS)
    await waitFor(() =>
      expect(result.current.data?.[0]?.status).toBe('completed'),
    )
    expect(listPlans).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(PLANS_REFETCH_MS * 3)
    expect(listPlans).toHaveBeenCalledTimes(2)
  })

  it('intervalo: 5 s com algum plano aberto; parado sem planos ou só terminados', () => {
    expect(plansRefetchInterval(undefined)).toBe(false)
    expect(plansRefetchInterval([])).toBe(false)
    expect(
      plansRefetchInterval([
        planView({ status: 'replaced' }),
        planView({ status: 'cancelled' }),
      ]),
    ).toBe(false)
    expect(
      plansRefetchInterval([
        planView({ status: 'completed' }),
        planView({ status: 'awaiting_start' }),
      ]),
    ).toBe(5_000)
    expect(plansRefetchInterval([planView({ status: 'failed' })])).toBe(5_000)
  })

  it('sem empresa ou projeto não pede nada', () => {
    const { wrapper } = createHookWrapper()
    renderHook(() => usePlans(undefined, 'p1'), { wrapper })
    renderHook(() => usePlans('c1', undefined), { wrapper })
    expect(listPlans).not.toHaveBeenCalled()
  })
})
