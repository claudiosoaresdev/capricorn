import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { errorCodeOf } from '@/lib/api/errors'
import { verifyTwoFactor } from '@/services/auth.service'
import { useAuthStore } from '@/stores/auth-store'
import { useUiStore } from '@/stores/ui-store'
import { apiError } from '@/testing/api-error'
import { createHookWrapper } from '@/testing/providers'

import { sessionQueryKey } from './use-session'
import { useVerifyTwoFactor } from './use-verify-two-factor'

vi.mock('@/services/auth.service', () => ({ verifyTwoFactor: vi.fn() }))
const post = vi.mocked(verifyTwoFactor)
const pair = { accessToken: 'at-1', sessionId: 'sid', expiresIn: 900 }

describe('useVerifyTwoFactor', () => {
  beforeEach(() => {
    post.mockReset()
    useAuthStore.getState().clear()
    useUiStore.setState({ twoFactorChallenge: 'ch-1' })
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
    )
  })

  it('código do app com o desafio → guarda o access e invalida a sessão', async () => {
    post.mockResolvedValueOnce(pair)
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, null)
    const { result } = renderHook(() => useVerifyTwoFactor(), { wrapper })

    await act(() => result.current.mutateAsync({ code: '123456' }))

    expect(post).toHaveBeenCalledWith({
      code: '123456',
      challengeToken: 'ch-1',
      deviceName: 'Firefox no Linux',
    })
    expect(useAuthStore.getState().accessToken).toBe('at-1')
    expect(useUiStore.getState().twoFactorChallenge).toBeNull()
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(true)
  })

  it('código de recuperação', async () => {
    post.mockResolvedValueOnce(pair)
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useVerifyTwoFactor(), { wrapper })
    await act(() => result.current.mutateAsync({ recoveryCode: 'k7qm-2x9d' }))
    expect(post).toHaveBeenCalledWith({
      recoveryCode: 'k7qm-2x9d',
      challengeToken: 'ch-1',
      deviceName: 'Firefox no Linux',
    })
  })

  it('sem desafio em memória → invalid_token sem chamar a API', async () => {
    useUiStore.setState({ twoFactorChallenge: null })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useVerifyTwoFactor(), { wrapper })
    act(() => result.current.mutate({ code: '000000' }))
    await waitFor(() =>
      expect(errorCodeOf(result.current.error)).toBe('invalid_token'),
    )
    expect(post).not.toHaveBeenCalled()
  })

  it('desafio vencido na API → esquece o desafio', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_token'))
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useVerifyTwoFactor(), { wrapper })
    act(() => result.current.mutate({ code: '000000' }))
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(useUiStore.getState().twoFactorChallenge).toBeNull()
  })

  it('código errado mantém o desafio', async () => {
    post.mockRejectedValueOnce(apiError(401, 'invalid_code'))
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useVerifyTwoFactor(), { wrapper })
    act(() => result.current.mutate({ code: '000000' }))
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(useUiStore.getState().twoFactorChallenge).toBe('ch-1')
  })
})
