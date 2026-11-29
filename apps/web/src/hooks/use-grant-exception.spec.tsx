import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { grantException } from '@/services/project-permissions.service'
import { createHookWrapper } from '@/testing/providers'

import { useGrantException } from './use-grant-exception'
import { projectPermissionsQueryKey } from './use-project-permissions'

vi.mock('@/services/project-permissions.service', () => ({
  grantException: vi.fn(),
}))
const grant = vi.mocked(grantException)

describe('useGrantException', () => {
  it('dá a exceção e recarrega a tela', async () => {
    grant.mockResolvedValueOnce({ id: 'e9' })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useGrantException('c1', 'p1'), {
      wrapper,
    })

    const input = { agentId: 'a1', action: 'PUSH' } as const
    await expect(act(() => result.current.mutateAsync(input))).resolves.toEqual(
      { id: 'e9' },
    )

    expect(grant).toHaveBeenCalledWith('c1', 'p1', input)
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: projectPermissionsQueryKey('c1', 'p1'),
    })
  })
})
