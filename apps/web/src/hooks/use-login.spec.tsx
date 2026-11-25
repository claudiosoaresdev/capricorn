import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { signIn } from '@/services/auth.service'
import { useAuthStore } from '@/stores/auth-store'
import { useUiStore } from '@/stores/ui-store'
import { createHookWrapper } from '@/testing/providers'

import { useLogin } from './use-login'
import { sessionQueryKey } from './use-session'

vi.mock('@/services/auth.service', () => ({ signIn: vi.fn() }))
const post = vi.mocked(signIn)

const chromeOnMac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const credentials = {
  email: 'ana@capricornlabs.dev',
  password: 'senha-forte-12',
}

describe('useLogin', () => {
  beforeEach(() => {
    post.mockReset()
    useAuthStore.getState().clear()
    useUiStore.setState({ twoFactorChallenge: null })
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(chromeOnMac)
  })

  it('POST /auth/login com o aparelho; guarda o access em memória e invalida a sessão', async () => {
    post.mockResolvedValueOnce({
      accessToken: 'at-1',
      sessionId: 'sid',
      expiresIn: 900,
    })
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, null)
    const { result } = renderHook(() => useLogin(), { wrapper })

    await expect(
      act(() => result.current.mutateAsync(credentials)),
    ).resolves.toBe('signed-in')

    expect(post).toHaveBeenCalledWith({
      ...credentials,
      deviceName: 'Chrome no macOS',
    })
    expect(useAuthStore.getState().accessToken).toBe('at-1')
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(true)
  })

  it('duas etapas: guarda o desafio e não mexe na sessão', async () => {
    post.mockResolvedValueOnce({
      mfaRequired: true,
      challengeToken: 'ch-1',
      expiresIn: 300,
    })
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, null)
    const { result } = renderHook(() => useLogin(), { wrapper })

    await expect(
      act(() => result.current.mutateAsync(credentials)),
    ).resolves.toBe('mfa-required')
    expect(useUiStore.getState().twoFactorChallenge).toBe('ch-1')
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(
      false,
    )
  })

  it('a senha não fica no cache de mutações', async () => {
    post.mockResolvedValueOnce({
      accessToken: 'at-1',
      sessionId: 'sid',
      expiresIn: 900,
    })
    const { wrapper, queryClient } = createHookWrapper()
    const { result, unmount } = renderHook(() => useLogin(), { wrapper })
    await act(() => result.current.mutateAsync(credentials))
    unmount()
    await waitFor(() =>
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0),
    )
  })

  it('repassa o erro da API', async () => {
    const error = new Error('invalid_credentials')
    post.mockRejectedValueOnce(error)
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useLogin(), { wrapper })
    act(() => result.current.mutate(credentials))
    await waitFor(() => expect(result.current.error).toBe(error))
  })
})
