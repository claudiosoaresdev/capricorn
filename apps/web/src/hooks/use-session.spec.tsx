import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionApi } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { sessionQueryKey, useSession } from './use-session'

vi.mock('@/lib/api/client', () => ({ sessionApi: { get: vi.fn() } }))
const get = vi.mocked(sessionApi.get)

const me = {
  user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified: true },
  companies: [],
}

describe('useSession', () => {
  beforeEach(() => get.mockReset())

  it('GET /api/session e guarda em ["session"]', async () => {
    get.mockResolvedValueOnce({ data: me })
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useSession(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(me))
    expect(get).toHaveBeenCalledWith('')
    expect(queryClient.getQueryData(sessionQueryKey)).toEqual(me)
  })

  it('erro (sem sessão) fica em error', async () => {
    const error = new Error('401')
    get.mockRejectedValueOnce(error)
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useSession(), { wrapper })
    await waitFor(() => expect(result.current.error).toBe(error))
  })
})
