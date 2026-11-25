import { useQuery } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionApi } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useAcceptInvite } from './use-accept-invite'
import { sessionQueryKey } from './use-session'

vi.mock('@/lib/api/client', () => ({ sessionApi: { post: vi.fn() } }))
const post = vi.mocked(sessionApi.post)

const chromeOnMac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

describe('useAcceptInvite', () => {
  beforeEach(() => {
    post.mockReset()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(chromeOnMac)
  })

  it('com sessão: só o token; invalida a sessão sem buscar agora', async () => {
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

    await expect(
      act(() => result.current.mutateAsync({ token: 'convite-1' })),
    ).resolves.toEqual({ membershipId: 'm-1' })

    expect(post).toHaveBeenCalledWith('/invite/accept', { token: 'convite-1' })
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(true)
    expect(fetchSession).toHaveBeenCalledTimes(1)
  })

  it('conta nova: nome, senha e o nome do aparelho', async () => {
    post.mockResolvedValueOnce({ data: { membershipId: 'm-2' } })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useAcceptInvite(), { wrapper })

    await act(() =>
      result.current.mutateAsync({
        token: 'convite-1',
        name: 'Carla Dias',
        password: 'senha-forte-12',
      }),
    )

    expect(post).toHaveBeenCalledWith('/invite/accept', {
      token: 'convite-1',
      name: 'Carla Dias',
      password: 'senha-forte-12',
      deviceName: 'Chrome no macOS',
    })
  })

  it('a senha não fica no cache de mutações', async () => {
    post.mockResolvedValueOnce({ data: { membershipId: 'm-2' } })
    const { wrapper, queryClient } = createHookWrapper()
    const { result, unmount } = renderHook(() => useAcceptInvite(), {
      wrapper,
    })
    await act(() =>
      result.current.mutateAsync({
        token: 'convite-1',
        name: 'Carla Dias',
        password: 'senha-forte-12',
      }),
    )
    unmount()
    await waitFor(() =>
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0),
    )
  })
})
