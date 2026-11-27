import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { listApprovals } from '@/services/approvals.service'
import { hireApproval } from '@/testing/approval-fixtures'
import { createHookWrapper } from '@/testing/providers'

import {
  APPROVALS_REFETCH_MS,
  approvalsQueryKey,
  useApprovals,
} from './use-approvals'

vi.mock('@/services/approvals.service', () => ({ listApprovals: vi.fn() }))
const list = vi.mocked(listApprovals)

describe('useApprovals', () => {
  it('busca os pedidos (todos os projetos ou um) e se atualiza sozinho', async () => {
    const view = { items: [hireApproval()], pendingCount: 1 }
    list.mockResolvedValue(view)
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useApprovals('c1', 'p1'), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(view))
    expect(list).toHaveBeenCalledWith('c1', 'p1')
    expect(APPROVALS_REFETCH_MS).toBe(5_000)
    const query = queryClient
      .getQueryCache()
      .find({ queryKey: approvalsQueryKey('c1', 'p1') })
    expect(
      (query?.options as { refetchInterval?: number }).refetchInterval,
    ).toBe(5_000)
    expect(approvalsQueryKey('c1')).toEqual([
      'companies',
      'c1',
      'approvals',
      'all',
    ])
  })

  it('sem empresa não busca', () => {
    list.mockReset()
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useApprovals(undefined), { wrapper })
    expect(result.current.fetchStatus).toBe('idle')
    expect(list).not.toHaveBeenCalled()
  })
})
