import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useRequestLoginCode } from './use-request-login-code'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

const chromeOnMac =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

describe('useRequestLoginCode', () => {
  beforeEach(() => {
    post.mockReset()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(chromeOnMac)
  })

  it('POST /auth/login/code/request (BFF, rota pública) com e-mail e aparelho', async () => {
    post.mockResolvedValueOnce({ status: 202, data: '' })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useRequestLoginCode(), { wrapper })

    await act(() =>
      result.current.mutateAsync({ email: 'ana@capricornlabs.dev' }),
    )

    expect(post).toHaveBeenCalledWith('/auth/login/code/request', {
      email: 'ana@capricornlabs.dev',
      deviceName: 'Chrome no macOS',
    })
  })

  it('repassa o erro da API', async () => {
    const error = new Error('rate_limited')
    post.mockRejectedValueOnce(error)
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useRequestLoginCode(), { wrapper })
    act(() => result.current.mutate({ email: 'ana@capricornlabs.dev' }))
    await waitFor(() => expect(result.current.error).toBe(error))
  })
})
