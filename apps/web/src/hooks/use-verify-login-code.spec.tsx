import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { verifyLoginCode } from '@/services/auth.service'
import { useAuthStore } from '@/stores/auth-store'
import { createHookWrapper } from '@/testing/providers'

import { sessionQueryKey } from './use-session'
import { useVerifyLoginCode } from './use-verify-login-code'

vi.mock('@/services/auth.service', () => ({ verifyLoginCode: vi.fn() }))
const post = vi.mocked(verifyLoginCode)

const chromeOnMac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const input = { email: 'ana@capricornlabs.dev', code: '482913' }

describe('useVerifyLoginCode', () => {
  beforeEach(() => {
    post.mockReset()
    useAuthStore.getState().clear()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(chromeOnMac)
  })

  it('POST /auth/login/code/verify com o aparelho; guarda o access e invalida a sessão', async () => {
    post.mockResolvedValueOnce({
      accessToken: 'at-1',
      sessionId: 'sid',
      expiresIn: 900,
    })
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, null)
    const { result } = renderHook(() => useVerifyLoginCode(), { wrapper })

    await expect(act(() => result.current.mutateAsync(input))).resolves.toBe(
      'signed-in',
    )
    expect(post).toHaveBeenCalledWith({
      ...input,
      deviceName: 'Chrome no macOS',
    })
    expect(useAuthStore.getState().accessToken).toBe('at-1')
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(true)
  })

  it('duas etapas → mfa-required', async () => {
    post.mockResolvedValueOnce({
      mfaRequired: true,
      challengeToken: 'ch-1',
      expiresIn: 300,
    })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useVerifyLoginCode(), { wrapper })
    await expect(act(() => result.current.mutateAsync(input))).resolves.toBe(
      'mfa-required',
    )
  })
})
