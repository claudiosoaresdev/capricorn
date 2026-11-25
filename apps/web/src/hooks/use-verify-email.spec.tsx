import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper, QueryWrapper } from '@/testing/providers'

import { useVerifyEmail } from './use-verify-email'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

describe('useVerifyEmail', () => {
  beforeEach(() => post.mockReset())

  it('POST /auth/verify-email com o token no corpo', async () => {
    post.mockResolvedValueOnce({ status: 204, data: '' })
    const { result } = renderHook(() => useVerifyEmail(), {
      wrapper: QueryWrapper,
    })

    await act(() => result.current.mutateAsync('tok-123'))

    expect(post).toHaveBeenCalledWith('/auth/verify-email', {
      token: 'tok-123',
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })

  it('repassa o erro da API', async () => {
    const error = new Error('invalid_token')
    post.mockRejectedValueOnce(error)
    const { result } = renderHook(() => useVerifyEmail(), {
      wrapper: QueryWrapper,
    })

    act(() => result.current.mutate('tok'))

    await waitFor(() => expect(result.current.error).toBe(error))
  })
  it('não guarda o token no cache de mutações', async () => {
    post.mockResolvedValueOnce({ status: 204, data: '' })
    const { wrapper, queryClient } = createHookWrapper()
    const { result, unmount } = renderHook(() => useVerifyEmail(), { wrapper })

    await act(() => result.current.mutateAsync('tok-secreto'))
    unmount()
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))

    const variables = JSON.stringify(
      queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state.variables),
    )
    expect(variables).not.toContain('tok-secreto')
  })
})
