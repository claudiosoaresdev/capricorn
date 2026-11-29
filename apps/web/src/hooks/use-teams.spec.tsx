import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useTeams } from './use-teams'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn() } }))

describe('useTeams', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset()
  })

  it('GET /companies/:id/teams', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { capri: null, teams: [{ id: 't1' }] },
    })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useTeams('c1'), { wrapper })
    await waitFor(() =>
      expect(result.current.data).toEqual({
        capri: null,
        teams: [{ id: 't1' }],
      }),
    )
    expect(api.get).toHaveBeenCalledWith('/companies/c1/teams')
  })

  it('sem empresa não busca', () => {
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useTeams(undefined), { wrapper })
    expect(result.current.fetchStatus).toBe('idle')
    expect(api.get).not.toHaveBeenCalled()
  })
})
