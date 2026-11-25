import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionApi } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { sessionQueryKey } from './use-session'
import { useVerifyLoginCode } from './use-verify-login-code'

vi.mock('@/lib/api/client', () => ({ sessionApi: { post: vi.fn() } }))
const post = vi.mocked(sessionApi.post)

const chromeOnMac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const input = { email: 'ana@capricornlabs.dev', code: '482913' }

describe('useVerifyLoginCode', () => {
  beforeEach(() => {
    post.mockReset()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(chromeOnMac)
  })

  it('POST /api/session/login-code com o aparelho e invalida a sessão', async () => {
    post.mockResolvedValueOnce({ data: { ok: true } })
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, null)
    const { result } = renderHook(() => useVerifyLoginCode(), { wrapper })

    await expect(act(() => result.current.mutateAsync(input))).resolves.toEqual(
      { ok: true },
    )

    expect(post).toHaveBeenCalledWith('/login-code', {
      ...input,
      deviceName: 'Chrome no macOS',
    })
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(true)
  })

  it('duas etapas: devolve { mfaRequired } e não mexe na sessão', async () => {
    post.mockResolvedValueOnce({ data: { mfaRequired: true, expiresIn: 300 } })
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, null)
    const { result } = renderHook(() => useVerifyLoginCode(), { wrapper })

    await expect(act(() => result.current.mutateAsync(input))).resolves.toEqual(
      { mfaRequired: true, expiresIn: 300 },
    )
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(
      false,
    )
  })

  it('o código não fica no cache de mutações', async () => {
    post.mockResolvedValueOnce({ data: { ok: true } })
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
