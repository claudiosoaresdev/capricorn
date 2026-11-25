import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fetchMe } from '@/lib/api/me'
import { createHookWrapper } from '@/testing/providers'

import { sessionQueryKey, useSession } from './use-session'

vi.mock('@/lib/api/me', () => ({ fetchMe: vi.fn() }))
const get = vi.mocked(fetchMe)

const me = {
  user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified: true },
  companies: [],
  twoFactor: { enabled: false, recoveryCodesLeft: 0 },
}

describe('useSession', () => {
  beforeEach(() => get.mockReset())

  it('GET /me e guarda em ["session"]', async () => {
    get.mockResolvedValueOnce(me)
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => useSession(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(me))
    expect(queryClient.getQueryData(sessionQueryKey)).toEqual(me)
  })

  it('sem sessão → null', async () => {
    get.mockResolvedValueOnce(null)
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useSession(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toBeNull()
  })

  it('erro da API fica em error', async () => {
    const error = new Error('500')
    get.mockRejectedValueOnce(error)
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useSession(), { wrapper })
    await waitFor(() => expect(result.current.error).toBe(error))
  })
})
