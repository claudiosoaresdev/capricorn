import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { undo } from '@/services/approvals.service'
import { hireApproval } from '@/testing/approval-fixtures'
import { createHookWrapper } from '@/testing/providers'

import { approvalsQueryKey } from './use-approvals'
import { useUndoApproval } from './use-undo-approval'

vi.mock('@/services/approvals.service', () => ({ undo: vi.fn() }))

describe('useUndoApproval', () => {
  it('desfaz, volta o pedido para pendente na lista e recarrega', async () => {
    const pending = hireApproval()
    vi.mocked(undo).mockResolvedValueOnce(pending)
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(approvalsQueryKey('c1', 'p1'), {
      items: [hireApproval({ status: 'approved' })],
      pendingCount: 0,
    })
    // lista ainda sem dados (carregando): fica como está
    queryClient
      .getQueryCache()
      .build(queryClient, { queryKey: approvalsQueryKey('c1', 'p2') })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useUndoApproval('c1'), { wrapper })

    await act(() => result.current.mutateAsync('ap1'))
    expect(undo).toHaveBeenCalledWith('c1', 'ap1')
    expect(queryClient.getQueryData(approvalsQueryKey('c1', 'p1'))).toEqual({
      items: [pending],
      pendingCount: 1,
    })
    expect(
      queryClient.getQueryData(approvalsQueryKey('c1', 'p2')),
    ).toBeUndefined()
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['companies', 'c1', 'approvals'],
    })
  })
})
