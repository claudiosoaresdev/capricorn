import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { signInWithCredentials } from '@/lib/auth/sign-in'
import { createHookWrapper } from '@/testing/providers'

import { sessionQueryKey } from './use-session'
import { useVerifyLoginCode } from './use-verify-login-code'
vi.mock('@/lib/auth/sign-in', () => ({ signInWithCredentials: vi.fn() }))

const post = vi.mocked(signInWithCredentials)

const chromeOnMac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const input = { email: 'ana@capricornlabs.dev', code: '482913' }

describe('useVerifyLoginCode', () => {
  beforeEach(() => {
    post.mockReset()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(chromeOnMac)
  })

  it('next-auth (code) com o aparelho e invalida a sessão', async () => {
    post.mockResolvedValueOnce('signed-in')
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, null)
    const { result } = renderHook(() => useVerifyLoginCode(), { wrapper })

    await expect(act(() => result.current.mutateAsync(input))).resolves.toBe(
      'signed-in',
    )

    expect(post).toHaveBeenCalledWith('code', {
      ...input,
      deviceName: 'Chrome no macOS',
    })
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(true)
  })

  it('duas etapas: devolve mfa-required e não mexe na sessão', async () => {
    post.mockResolvedValueOnce('mfa-required')
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, null)
    const { result } = renderHook(() => useVerifyLoginCode(), { wrapper })

    await expect(act(() => result.current.mutateAsync(input))).resolves.toBe(
      'mfa-required',
    )
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(
      false,
    )
  })

  it('o código não fica no cache de mutações', async () => {
    post.mockResolvedValueOnce('signed-in')
    const { wrapper, queryClient } = createHookWrapper()
    const { result, unmount } = renderHook(() => useVerifyLoginCode(), {
      wrapper,
    })
    await act(() => result.current.mutateAsync(input))
    unmount()
    await waitFor(() =>
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0),
    )
  })
})
