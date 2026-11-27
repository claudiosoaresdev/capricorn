import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useHireDraw } from './use-hire-draw'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))

describe('useHireDraw', () => {
  it('POST do sorteio com a função', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { name: 'Iara' } })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useHireDraw('c1'), { wrapper })

    await expect(
      act(() => result.current.mutateAsync('marketing.x')),
    ).resolves.toEqual({ name: 'Iara' })
    expect(api.post).toHaveBeenCalledWith('/companies/c1/hires/draw', {
      roleId: 'marketing.x',
    })
  })
})
