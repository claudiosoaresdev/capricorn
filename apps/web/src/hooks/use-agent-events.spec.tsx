import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useAgentEvents } from './use-agent-events'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn() } }))

describe('useAgentEvents', () => {
  it('GET …/agents/:agentId/events', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { items: [{ action: 'agent.hired' }] },
    })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useAgentEvents('c1', 'a1'), {
      wrapper,
    })
    await waitFor(() =>
      expect(result.current.data).toEqual([{ action: 'agent.hired' }]),
    )
    expect(api.get).toHaveBeenCalledWith('/companies/c1/agents/a1/events')
  })

  it('sem empresa não busca', () => {
    vi.mocked(api.get).mockClear()
    const { wrapper } = createHookWrapper()
    renderHook(() => useAgentEvents(undefined, 'a1'), { wrapper })
    expect(api.get).not.toHaveBeenCalled()
  })
})
