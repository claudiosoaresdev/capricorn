import { useQuery } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { signInWithCredentials } from '@/lib/auth/sign-in'
import { createHookWrapper } from '@/testing/providers'

import { useAcceptInvite } from './use-accept-invite'
import { sessionQueryKey } from './use-session'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
vi.mock('@/lib/auth/sign-in', () => ({ signInWithCredentials: vi.fn() }))
const post = vi.mocked(api.post)
const signIn = vi.mocked(signInWithCredentials)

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

  it('conta nova: entra pelo next-auth com nome, senha e o aparelho', async () => {
    signIn.mockResolvedValueOnce('signed-in')
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useAcceptInvite(), { wrapper })

    await act(() => result.current.mutateAsync(newAccount))

    expect(signIn).toHaveBeenCalledWith('invite', {
      ...newAccount,
      deviceName: 'Chrome no macOS',
    })
    expect(post).not.toHaveBeenCalled()
  })

  it('a senha não fica no cache de mutações', async () => {
    signIn.mockResolvedValueOnce('signed-in')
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
