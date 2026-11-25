import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionApi } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useLogin } from './use-login'
import { sessionQueryKey } from './use-session'

vi.mock('@/lib/api/client', () => ({ sessionApi: { post: vi.fn() } }))
const post = vi.mocked(sessionApi.post)

const chromeOnMac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const credentials = {
  email: 'ana@capricornlabs.dev',
  password: 'senha-forte-12',
}

describe('useLogin', () => {
  beforeEach(() => {
    post.mockReset()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(chromeOnMac)
  })

  it('POST /api/session/login com o nome do aparelho e invalida a sessão', async () => {
    post.mockResolvedValueOnce({ data: { ok: true } })
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, null)
    const { result } = renderHook(() => useLogin(), { wrapper })

    await act(() => result.current.mutateAsync(credentials))

    expect(post).toHaveBeenCalledWith('/login', {
      ...credentials,
      deviceName: 'Chrome no macOS',
    })
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(true)
  })

  it('duas etapas: devolve { mfaRequired } e não mexe na sessão', async () => {
    post.mockResolvedValueOnce({ data: { mfaRequired: true, expiresIn: 300 } })
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, null)
    const { result } = renderHook(() => useLogin(), { wrapper })

    await expect(
      act(() => result.current.mutateAsync(credentials)),
    ).resolves.toEqual({ mfaRequired: true, expiresIn: 300 })
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(
      false,
    )
  })

  it('a senha não fica no cache de mutações', async () => {
    post.mockResolvedValueOnce({ data: { ok: true } })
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
