import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionApi } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useLogout } from './use-logout'
import { sessionQueryKey } from './use-session'

vi.mock('@/lib/api/client', () => ({ sessionApi: { post: vi.fn() } }))
const post = vi.mocked(sessionApi.post)

const me = { user: { name: 'Ana' }, companies: [] }

describe('useLogout', () => {
  beforeEach(() => post.mockReset())

  it('POST /api/session/logout, zera a sessão e apaga os outros dados', async () => {
    post.mockResolvedValueOnce({ status: 204 })
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, me)
    queryClient.setQueryData(['sessions'], { sessions: [] })
    const { result } = renderHook(() => useLogout(), { wrapper })

    await act(() => result.current.mutateAsync())

    expect(post).toHaveBeenCalledWith('/logout')
    expect(queryClient.getQueryData(sessionQueryKey)).toBeNull()
    expect(queryClient.getQueryData(['sessions'])).toBeUndefined()
  })

  it('mesmo com erro, zera a sessão local (os cookies já foram limpos)', async () => {
    post.mockRejectedValueOnce(new Error('network'))
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, me)
    const { result } = renderHook(() => useLogout(), { wrapper })

    await act(() => result.current.mutateAsync().catch(() => undefined))

    expect(queryClient.getQueryData(sessionQueryKey)).toBeNull()
  })
})
