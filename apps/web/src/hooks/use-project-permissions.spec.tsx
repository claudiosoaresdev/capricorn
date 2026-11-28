import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getProjectPermissions } from '@/services/project-permissions.service'
import { permissionsView } from '@/testing/permission-fixtures'
import { createHookWrapper } from '@/testing/providers'

import {
  projectPermissionsQueryKey,
  useProjectPermissions,
} from './use-project-permissions'

vi.mock('@/services/project-permissions.service', () => ({
  getProjectPermissions: vi.fn(),
}))
const get = vi.mocked(getProjectPermissions)

describe('useProjectPermissions', () => {
  beforeEach(() => get.mockReset())

  it('busca as permissões do projeto', async () => {
    get.mockResolvedValueOnce(permissionsView())
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useProjectPermissions('c1', 'p1'), {
      wrapper,
    })
    await waitFor(() => expect(result.current.data).toEqual(permissionsView()))
    expect(get).toHaveBeenCalledWith('c1', 'p1')
    expect(
      queryClient.getQueryData(projectPermissionsQueryKey('c1', 'p1')),
    ).toEqual(permissionsView())
  })

  it('sem projeto não busca', () => {
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(
      () => useProjectPermissions('c1', undefined),
      {
        wrapper,
      },
    )
    expect(result.current.fetchStatus).toBe('idle')
    expect(get).not.toHaveBeenCalled()
  })
})
