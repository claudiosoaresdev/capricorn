import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { approve, reject } from '@/services/approvals.service'
import { apiError } from '@/testing/api-error'
import { hireApproval } from '@/testing/approval-fixtures'
import { createHookWrapper } from '@/testing/providers'

import { approvalsQueryKey } from './use-approvals'
import { useDecideApproval } from './use-decide-approval'

vi.mock('@/services/approvals.service', () => ({
  approve: vi.fn(),
  reject: vi.fn(),
}))

describe('useDecideApproval', () => {
  beforeEach(() => {
    vi.mocked(approve).mockReset()
    vi.mocked(reject).mockReset()
  })

  it('aprovar troca o pedido na lista e recarrega o Sua vez', async () => {
    const approved = hireApproval({ status: 'approved' })
    vi.mocked(approve).mockResolvedValueOnce(approved)
    const { wrapper, queryClient } = createHookWrapper()
    const other = hireApproval({ id: 'ap2' })
    queryClient.setQueryData(approvalsQueryKey('c1'), {
      items: [hireApproval(), other],
      pendingCount: 2,
    })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useDecideApproval('c1'), { wrapper })

    await act(() =>
      result.current.mutateAsync({ approvalId: 'ap1', decision: 'approve' }),
    )
    expect(approve).toHaveBeenCalledWith('c1', 'ap1', undefined)
    expect(queryClient.getQueryData(approvalsQueryKey('c1'))).toEqual({
      items: [approved, other],
      pendingCount: 1,
    })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['companies', 'c1', 'approvals'],
    })
  })

  it('aprovar com o Sempre para manda always', async () => {
    vi.mocked(approve).mockResolvedValueOnce(hireApproval())
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useDecideApproval('c1'), { wrapper })

    await act(() =>
      result.current.mutateAsync({
        approvalId: 'ap1',
        decision: 'approve',
        always: true,
      }),
    )
    expect(approve).toHaveBeenCalledWith('c1', 'ap1', true)
  })

  it('recusar manda o motivo; erro também recarrega', async () => {
    vi.mocked(reject).mockRejectedValueOnce(
      apiError(409, 'approval_already_decided'),
    )
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useDecideApproval('c1'), { wrapper })

    await act(() =>
      result.current
        .mutateAsync({ approvalId: 'ap1', decision: 'reject', reason: 'Não' })
        .catch(() => undefined),
    )
    expect(reject).toHaveBeenCalledWith('c1', 'ap1', 'Não')
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ['companies', 'c1', 'approvals'],
    })
  })
})
