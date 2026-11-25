import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionApi } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { sessionQueryKey } from './use-session'
import { useVerifyTwoFactor } from './use-verify-two-factor'

vi.mock('@/lib/api/client', () => ({ sessionApi: { post: vi.fn() } }))
const post = vi.mocked(sessionApi.post)

describe('useVerifyTwoFactor', () => {
  beforeEach(() => {
    post.mockReset()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
    )
  })

  it('código do app → POST /api/session/two-factor e invalida a sessão', async () => {
    post.mockResolvedValueOnce({ data: { ok: true } })
    const { wrapper, queryClient } = createHookWrapper()
    queryClient.setQueryData(sessionQueryKey, null)
    const { result } = renderHook(() => useVerifyTwoFactor(), { wrapper })

    await act(() => result.current.mutateAsync({ code: '123456' }))

    expect(post).toHaveBeenCalledWith('/two-factor', {
      code: '123456',
      deviceName: 'Firefox no Linux',
    })
    expect(queryClient.getQueryState(sessionQueryKey)?.isInvalidated).toBe(true)
  })

  it('código de recuperação', async () => {
    post.mockResolvedValueOnce({ data: { ok: true } })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useVerifyTwoFactor(), { wrapper })
    await act(() => result.current.mutateAsync({ recoveryCode: 'k7qm-2x9d' }))
    expect(post).toHaveBeenCalledWith('/two-factor', {
      recoveryCode: 'k7qm-2x9d',
      deviceName: 'Firefox no Linux',
    })
  })

  it('repassa o erro', async () => {
    const error = new Error('invalid_code')
    post.mockRejectedValueOnce(error)
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useVerifyTwoFactor(), { wrapper })
    act(() => result.current.mutate({ code: '000000' }))
    await waitFor(() => expect(result.current.error).toBe(error))
  })
})
