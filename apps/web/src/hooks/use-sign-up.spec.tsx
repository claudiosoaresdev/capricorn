import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { QueryWrapper } from '@/testing/providers'

import { useSignUp } from './use-sign-up'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

describe('useSignUp', () => {
  beforeEach(() => post.mockReset())

  it('POST /auth/signup com nome, e-mail e senha', async () => {
    post.mockResolvedValueOnce({ status: 202, data: '' })
    const { result } = renderHook(() => useSignUp(), { wrapper: QueryWrapper })

    const input = {
      name: 'Claudio',
      email: 'claudio@capricornlabs.dev',
      password: 'senha-bem-longa',
    }
    await act(() => result.current.mutateAsync(input))

    expect(post).toHaveBeenCalledWith('/auth/signup', input)
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })

  it('repassa o erro da API', async () => {
    const error = new Error('falhou')
    post.mockRejectedValueOnce(error)
    const { result } = renderHook(() => useSignUp(), { wrapper: QueryWrapper })

    act(() =>
      result.current.mutate({ name: 'a', email: 'a@b.co', password: 'x' }),
    )

    await waitFor(() => expect(result.current.error).toBe(error))
  })
})
