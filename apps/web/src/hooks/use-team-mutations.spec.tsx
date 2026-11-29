import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'
import { marketingTeam } from '@/testing/team-fixtures'

import { agentQueryKey } from './use-agent'
import { spendingQueryKey } from './use-spending'
import {
  useCreateSquad,
  useCreateTeam,
  useMoveAgent,
  useSetSquadLeader,
} from './use-team-mutations'
import { teamsQueryKey } from './use-teams'

vi.mock('@/lib/api/client', () => ({
  api: { post: vi.fn(), put: vi.fn(), patch: vi.fn() },
}))

function setup<T>(hook: () => T) {
  const { wrapper, queryClient } = createHookWrapper()
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const { result } = renderHook(hook, { wrapper })
  return { result, invalidate }
}

describe('use-team-mutations', () => {
  beforeEach(() => vi.clearAllMocks())

  it('useCreateTeam: POST e recarrega as equipes', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: marketingTeam([]) })
    const { result, invalidate } = setup(() => useCreateTeam('c1'))
    await act(() => result.current.mutateAsync('marketing'))
    expect(api.post).toHaveBeenCalledWith('/companies/c1/teams', {
      sector: 'marketing',
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: teamsQueryKey('c1') })
  })

  it('useCreateSquad: POST e recarrega as equipes e os limites', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { id: 's9' } })
    const { result, invalidate } = setup(() => useCreateSquad('c1'))
    await expect(
      act(() =>
        result.current.mutateAsync({
          teamId: 't1',
          name: 'Squad Mídia paga',
          memberIds: [],
          monthlyLimitUsd: null,
        }),
      ),
    ).resolves.toEqual({ id: 's9' })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: teamsQueryKey('c1') })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: spendingQueryKey('c1'),
    })
  })

  it('useSetSquadLeader: PUT e recarrega as equipes', async () => {
    vi.mocked(api.put).mockResolvedValueOnce({ data: marketingTeam() })
    const { result, invalidate } = setup(() => useSetSquadLeader('c1', 's1'))
    await act(() => result.current.mutateAsync({ mode: 'auto' }))
    expect(api.put).toHaveBeenCalledWith('/companies/c1/squads/s1/leader', {
      mode: 'auto',
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: teamsQueryKey('c1') })
  })

  it('useMoveAgent: PATCH e recarrega as equipes e a ficha', async () => {
    vi.mocked(api.patch).mockResolvedValueOnce({ data: { id: 'a3' } })
    const { result, invalidate } = setup(() => useMoveAgent('c1'))
    await act(() =>
      result.current.mutateAsync({ agentId: 'a3', squadId: 's2' }),
    )
    expect(api.patch).toHaveBeenCalledWith('/companies/c1/agents/a3', {
      squadId: 's2',
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: teamsQueryKey('c1') })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: agentQueryKey('c1', 'a3'),
    })
  })
})
