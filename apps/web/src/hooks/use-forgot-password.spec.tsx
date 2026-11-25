import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { QueryWrapper } from '@/testing/providers'

import { useForgotPassword } from './use-forgot-password'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

describe('useForgotPassword', () => {
  beforeEach(() => post.mockReset())

  it('POST /auth/password/forgot com o e-mail', async () => {
    post.mockResolvedValueOnce({ status: 202, data: '' })
    const { result } = renderHook(() => useForgotPassword(), {
      wrapper: QueryWrapper,
    })

    await act(() =>
      result.current.mutateAsync({ email: 'ana@capricornlabs.dev' }),
    )

    expect(post).toHaveBeenCalledWith('/auth/password/forgot', {
      email: 'ana@capricornlabs.dev',
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })

  it('repassa o erro da API', async () => {
    const error = new Error('rate_limited')
    post.mockRejectedValueOnce(error)
    const { result } = renderHook(() => useForgotPassword(), {
      wrapper: QueryWrapper,
    })

    act(() => result.current.mutate({ email: 'ana@capricornlabs.dev' }))

    await waitFor(() => expect(result.current.error).toBe(error))
  })
})
