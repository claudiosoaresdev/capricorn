import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { revokeException } from '@/services/project-permissions.service'
import { exceptionItem, permissionsView } from '@/testing/permission-fixtures'
import { createHookWrapper } from '@/testing/providers'

import { projectPermissionsQueryKey } from './use-project-permissions'
import { useRevokeException } from './use-revoke-exception'

vi.mock('@/services/project-permissions.service', () => ({
  revokeException: vi.fn(),
}))
const revoke = vi.mocked(revokeException)

describe('useRevokeException', () => {
  it('revoga, tira a exceção da lista e recarrega', async () => {
    revoke.mockResolvedValueOnce(undefined)
    const { wrapper, queryClient } = createHookWrapper()
    const key = projectPermissionsQueryKey('c1', 'p1')
    const kept = exceptionItem({ id: 'e2', agentName: 'Mira' })
    queryClient.setQueryData(
      key,
      permissionsView({ exceptions: [exceptionItem(), kept] }),
    )
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useRevokeException('c1', 'p1'), {
      wrapper,
    })

    await act(() => result.current.mutateAsync('e1'))
    expect(revoke).toHaveBeenCalledWith('c1', 'p1', 'e1')
    expect(queryClient.getQueryData(key)).toEqual(
      permissionsView({ exceptions: [kept] }),
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: key })
  })

  it('sem a lista em cache: só recarrega', async () => {
    revoke.mockResolvedValueOnce(undefined)
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useRevokeException('c1', 'p1'), {
      wrapper,
    })
    await act(() => result.current.mutateAsync('e1'))
    expect(
      queryClient.getQueryData(projectPermissionsQueryKey('c1', 'p1')),
    ).toBeUndefined()
  })
})
