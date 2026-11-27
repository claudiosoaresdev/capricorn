import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { setSpendingLimit } from '@/services/spending.service'
import { createHookWrapper } from '@/testing/providers'
import { spendingView } from '@/testing/spending-fixtures'

import { useSetSpendingLimit } from './use-set-spending-limit'
import { spendingQueryKey } from './use-spending'

vi.mock('@/services/spending.service', () => ({ setSpendingLimit: vi.fn() }))

describe('useSetSpendingLimit', () => {
  it('salva o limite e troca a visão em cache pela devolvida', async () => {
    const updated = spendingView({
      company: { ...spendingView().company, limitUsd: 3000 },
    })
    vi.mocked(setSpendingLimit).mockResolvedValueOnce(updated)
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(spendingQueryKey('c1'), spendingView())
    const { result } = renderHook(() => useSetSpendingLimit('c1'), { wrapper })

    await act(() =>
      result.current.mutateAsync({ squadId: null, amountUsd: 3000 }),
    )
    expect(setSpendingLimit).toHaveBeenCalledWith('c1', {
      squadId: null,
      amountUsd: 3000,
    })
    expect(queryClient.getQueryData(spendingQueryKey('c1'))).toEqual(updated)
  })
})
