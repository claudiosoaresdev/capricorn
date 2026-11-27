import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { agentQueryKey } from './use-agent'
import { agentEventsQueryKey } from './use-agent-events'
import { teamsQueryKey } from './use-teams'
import { useUpdateAgent } from './use-update-agent'

vi.mock('@/lib/api/client', () => ({ api: { patch: vi.fn() } }))

describe('useUpdateAgent', () => {
  it('PATCH, guarda a ficha nova e recarrega a árvore e os eventos', async () => {
    const detail = { id: 'a1', name: 'Bia' }
    vi.mocked(api.patch).mockResolvedValueOnce({ data: detail })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useUpdateAgent('c1', 'a1'), {
      wrapper,
    })

    await expect(
      act(() => result.current.mutateAsync({ name: 'Bia' })),
    ).resolves.toEqual(detail)
    expect(api.patch).toHaveBeenCalledWith('/companies/c1/agents/a1', {
      name: 'Bia',
    })
    expect(queryClient.getQueryData(agentQueryKey('c1', 'a1'))).toEqual(detail)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: teamsQueryKey('c1') })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: agentEventsQueryKey('c1', 'a1'),
    })
  })
})
