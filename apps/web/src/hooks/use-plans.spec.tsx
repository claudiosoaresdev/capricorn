import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { listPlans } from '@/services/plans.service'
import { planView } from '@/testing/plan-fixtures'
import { createHookWrapper } from '@/testing/providers'

import { PLANS_REFETCH_MS, plansQueryKey, usePlans } from './use-plans'

vi.mock('@/services/plans.service', () => ({ listPlans: vi.fn() }))

describe('usePlans', () => {
  beforeEach(() => vi.mocked(listPlans).mockReset())

  it('lista os planos do projeto e recarrega a cada 5 s', async () => {
    vi.mocked(listPlans).mockResolvedValue([planView()])
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => usePlans('c1', 'p1'), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual([planView()]))
    expect(listPlans).toHaveBeenCalledWith('c1', 'p1')
    expect(PLANS_REFETCH_MS).toBe(5_000)
    const query = queryClient
      .getQueryCache()
      .find({ queryKey: plansQueryKey('c1', 'p1') })
    expect(
      (query?.options as { refetchInterval?: number }).refetchInterval,
    ).toBe(5_000)
  })

  it('sem empresa ou projeto não pede nada', () => {
    const { wrapper } = createHookWrapper()
    renderHook(() => usePlans(undefined, 'p1'), { wrapper })
    renderHook(() => usePlans('c1', undefined), { wrapper })
    expect(listPlans).not.toHaveBeenCalled()
  })
})
