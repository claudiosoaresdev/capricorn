import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { listProjects } from '@/services/projects.service'
import { threeProjects } from '@/testing/project-fixtures'
import { createHookWrapper } from '@/testing/providers'

import {
  PROJECTS_REFETCH_MS,
  projectsQueryKey,
  useProjects,
} from './use-projects'

vi.mock('@/services/projects.service', () => ({ listProjects: vi.fn() }))
const list = vi.mocked(listProjects)

describe('useProjects', () => {
  it('busca os projetos da empresa e se atualiza a cada 10 s', async () => {
    list.mockResolvedValue(threeProjects())
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useProjects('c1'), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(threeProjects()))
    expect(list).toHaveBeenCalledWith('c1')
    expect(projectsQueryKey('c1')).toEqual(['companies', 'c1', 'projects'])
    const query = queryClient
      .getQueryCache()
      .find({ queryKey: projectsQueryKey('c1') })
    expect(
      (query?.options as { refetchInterval?: number }).refetchInterval,
    ).toBe(PROJECTS_REFETCH_MS)
    expect(PROJECTS_REFETCH_MS).toBe(10_000)
  })

  it('sem empresa não busca', () => {
    list.mockReset()
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useProjects(undefined), { wrapper })
    expect(result.current.fetchStatus).toBe('idle')
    expect(list).not.toHaveBeenCalled()
  })
})
