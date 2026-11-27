import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useRoles } from './use-roles'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn() } }))

describe('useRoles', () => {
  it('GET /companies/:id/roles', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: { roles: [{ id: 'r1' }] },
    })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useRoles('c1'), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual([{ id: 'r1' }]))
    expect(api.get).toHaveBeenCalledWith('/companies/c1/roles')
  })
})
