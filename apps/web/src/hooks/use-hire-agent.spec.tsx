import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useHireAgent } from './use-hire-agent'
import { teamsQueryKey } from './use-teams'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))

describe('useHireAgent', () => {
  it('POST /agents e recarrega a árvore', async () => {
    const agent = { id: 'a1', name: 'Iara', squadId: 's1' }
    vi.mocked(api.post).mockResolvedValueOnce({ data: { agent } })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useHireAgent('c1'), { wrapper })
    const input = {
      roleId: 'r1',
      name: 'Iara',
      iconFace: 1,
      iconScheme: 'b' as const,
      personality: {
        tone: 'direct' as const,
        pace: 'detailed' as const,
        stance: 'bold' as const,
        reporting: 'narrative' as const,
        blurb: 'x',
      },
      squad: { newName: 'Squad Lançamentos' },
    }

    await expect(act(() => result.current.mutateAsync(input))).resolves.toEqual(
      agent,
    )
    expect(api.post).toHaveBeenCalledWith('/companies/c1/agents', input)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: teamsQueryKey('c1') })
  })
})
