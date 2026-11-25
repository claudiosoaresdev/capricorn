import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { useAuthStore } from '@/stores/auth-store'
import { useCompanyStore } from '@/stores/company-store'
import { useUiStore } from '@/stores/ui-store'
import { createHookWrapper } from '@/testing/providers'

import { useLogout } from './use-logout'
import { sessionQueryKey } from './use-session'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

const me = { user: { name: 'Ana' }, companies: [] }

describe('useLogout', () => {
  beforeEach(() => {
    post.mockReset()
    useAuthStore.getState().setAccessToken('at-1', 900)
  })

  it('POST /auth/logout (a API apaga o cookie), esquece o access, zera a sessão e apaga os outros dados', async () => {
    post.mockResolvedValueOnce({ status: 204 })
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, me)
    queryClient.setQueryData(['sessions'], { sessions: [] })
    const { result } = renderHook(() => useLogout(), { wrapper })

    await act(() => result.current.mutateAsync())

    expect(post).toHaveBeenCalledWith('/auth/logout')
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(queryClient.getQueryData(sessionQueryKey)).toBeNull()
    expect(queryClient.getQueryData(['sessions'])).toBeUndefined()
  })

  it('mesmo com erro da API, esquece o access e zera a sessão local', async () => {
    post.mockRejectedValueOnce(new Error('network'))
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, me)
    const { result } = renderHook(() => useLogout(), { wrapper })

    await act(() => result.current.mutateAsync().catch(() => undefined))

    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(queryClient.getQueryData(sessionQueryKey)).toBeNull()
  })

  it('esquece o estado da conta fora do cache: convite, e-mail e empresa guardada', async () => {
    post.mockResolvedValueOnce({ status: 204 })
    useUiStore.setState({
      pendingInviteToken: 'convite-1',
      pendingEmail: 'ana@x.dev',
    })
    useCompanyStore.setState({ lastCompanyId: 'c1' })
    localStorage.setItem(
      'capricorn.company',
      JSON.stringify({ state: { lastCompanyId: 'c1' }, version: 0 }),
    )
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useLogout(), { wrapper })

    await act(() => result.current.mutateAsync())

    expect(useUiStore.getState().pendingInviteToken).toBeNull()
    expect(useUiStore.getState().pendingEmail).toBeNull()
    expect(useCompanyStore.getState().lastCompanyId).toBeNull()
    expect(localStorage.getItem('capricorn.company')).toBeNull()
  })
})
