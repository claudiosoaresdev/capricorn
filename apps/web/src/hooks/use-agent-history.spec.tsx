import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useAgentHistory } from './use-agent-history'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn() } }))

describe('useAgentHistory', () => {
  it('GET …/agents/:agentId/history', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { items: [{ chatId: 'ch1' }] },
    })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useAgentHistory('c1', 'a1'), {
      wrapper,
    })
    await waitFor(() =>
      expect(result.current.data).toEqual([{ chatId: 'ch1' }]),
    )
    expect(api.get).toHaveBeenCalledWith('/companies/c1/agents/a1/history')
  })

  it('sem empresa não busca', () => {
    vi.mocked(api.get).mockClear()
    const { wrapper } = createHookWrapper()
    renderHook(() => useAgentHistory(undefined, 'a1'), { wrapper })
    expect(api.get).not.toHaveBeenCalled()
  })
})
