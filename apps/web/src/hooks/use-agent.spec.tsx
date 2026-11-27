import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { agentQueryKey, useAgent } from './use-agent'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn() } }))

describe('useAgent', () => {
  it('GET /companies/:id/agents/:agentId', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: { id: 'a1' } })
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useAgent('c1', 'a1'), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual({ id: 'a1' }))
    expect(api.get).toHaveBeenCalledWith('/companies/c1/agents/a1')
    expect(queryClient.getQueryData(agentQueryKey('c1', 'a1'))).toEqual({
      id: 'a1',
    })
  })

  it('sem empresa não busca', () => {
    vi.mocked(api.get).mockClear()
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useAgent(undefined, 'a1'), {
      wrapper,
    })
    expect(result.current.fetchStatus).toBe('idle')
    expect(api.get).not.toHaveBeenCalled()
  })
})
