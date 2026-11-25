import { useQuery } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { acceptInviteWithNewAccount } from '@/services/invites.service'
import { useAuthStore } from '@/stores/auth-store'
import { createHookWrapper } from '@/testing/providers'

import { useAcceptInvite } from './use-accept-invite'
import { sessionQueryKey } from './use-session'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
vi.mock('@/services/invites.service', async (original) => ({
  ...(await original<typeof import('@/services/invites.service')>()),
  acceptInviteWithNewAccount: vi.fn(),
}))
const post = vi.mocked(api.post)
const signIn = vi.mocked(acceptInviteWithNewAccount)

const chromeOnMac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const newAccount = {
  token: 'convite-1',
  name: 'Carla Dias',
  password: 'senha-forte-12',
}

describe('useAcceptInvite', () => {
  beforeEach(() => {
    post.mockReset()
    signIn.mockReset()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(chromeOnMac)
  })

  it('com sessão: POST /invites/accept só com o token; invalida a sessão sem buscar agora', async () => {
    post.mockResolvedValueOnce({ data: { membershipId: 'm-1' } })
    const { wrapper, queryClient } = createHookWrapper()
    const fetchSession = vi.fn().mockResolvedValue(null)
    // um observador ativo da sessão (como a tela do convite)
    renderHook(
      () => useQuery({ queryKey: sessionQueryKey, queryFn: fetchSession }),
      { wrapper },
    )
    await waitFor(() => expect(fetchSession).toHaveBeenCalledTimes(1))
    const { result } = renderHook(() => useAcceptInvite(), { wrapper })

    await act(() => result.current.mutateAsync({ token: 'convite-1' }))

    expect(post).toHaveBeenCalledWith('/invites/accept', { token: 'convite-1' })
    expect(signIn).not.toHaveBeenCalled()
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(true)
    expect(fetchSession).toHaveBeenCalledTimes(1)
  })

  it('conta nova: cria a conta com nome, senha e o aparelho e guarda o access', async () => {
    signIn.mockResolvedValueOnce({
      membershipId: 'm-2',
      tokens: { accessToken: 'at-1', sessionId: 'sid', expiresIn: 900 },
    })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useAcceptInvite(), { wrapper })

    await act(() => result.current.mutateAsync(newAccount))

    expect(signIn).toHaveBeenCalledWith({
      ...newAccount,
      deviceName: 'Chrome no macOS',
    })
    expect(post).not.toHaveBeenCalled()
    expect(useAuthStore.getState().accessToken).toBe('at-1')
  })

  it('a senha não fica no cache de mutações', async () => {
    signIn.mockResolvedValueOnce({
      membershipId: 'm-2',
      tokens: { accessToken: 'at-1', sessionId: 'sid', expiresIn: 900 },
    })
    const { wrapper, queryClient } = createHookWrapper()
    const { result, unmount } = renderHook(() => useAcceptInvite(), {
      wrapper,
    })
    await act(() => result.current.mutateAsync(newAccount))
    unmount()
    await waitFor(() =>
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0),
    )
  })
})
