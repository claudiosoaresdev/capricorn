import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper, QueryWrapper } from '@/testing/providers'

import { useResetPassword } from './use-reset-password'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

describe('useResetPassword', () => {
  beforeEach(() => post.mockReset())

  it('POST /auth/password/reset com token e nova senha no corpo', async () => {
    post.mockResolvedValueOnce({ status: 204, data: '' })
    const { result } = renderHook(() => useResetPassword(), {
      wrapper: QueryWrapper,
    })

    await act(() =>
      result.current.mutateAsync({
        token: 'tok-123',
        newPassword: 'senha-bem-longa',
      }),
    )

    expect(post).toHaveBeenCalledWith('/auth/password/reset', {
      token: 'tok-123',
      newPassword: 'senha-bem-longa',
    })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })

  it('repassa o erro da API', async () => {
    const error = new Error('invalid_token')
    post.mockRejectedValueOnce(error)
    const { result } = renderHook(() => useResetPassword(), {
      wrapper: QueryWrapper,
    })

    act(() => result.current.mutate({ token: 't', newPassword: 'x' }))

    await waitFor(() => expect(result.current.error).toBe(error))
  })
  it('não guarda o token nem a senha no cache de mutações', async () => {
    post.mockResolvedValueOnce({ status: 204, data: '' })
    const { wrapper, queryClient } = createHookWrapper()
    const { result, unmount } = renderHook(() => useResetPassword(), {
      wrapper,
    })

    await act(() =>
      result.current.mutateAsync({
        token: 'tok-secreto',
        newPassword: 'senha-secreta-longa',
      }),
    )
    unmount()
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))

    const variables = JSON.stringify(
      queryClient
        .getMutationCache()
        .getAll()
        .map((mutation) => mutation.state.variables),
    )
    expect(variables).not.toContain('tok-secreto')
    expect(variables).not.toContain('senha-secreta-longa')
  })
})
