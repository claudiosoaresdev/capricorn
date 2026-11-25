import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import { useChangePassword } from './use-change-password'
import { sessionsQueryKey } from './use-sessions'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const post = vi.mocked(api.post)

describe('useChangePassword', () => {
  beforeEach(() => post.mockReset())

  it('POST /auth/password/change, devolve {revoked} e recarrega os aparelhos', async () => {
    post.mockResolvedValueOnce({ data: { revoked: 2 } })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useChangePassword(), { wrapper })

    let data: unknown
    await act(async () => {
      data = await result.current.mutateAsync({
        currentPassword: 'antiga',
        newPassword: 'nova senha bem longa',
      })
    })

    expect(post).toHaveBeenCalledWith('/auth/password/change', {
      currentPassword: 'antiga',
      newPassword: 'nova senha bem longa',
    })
    expect(data).toEqual({ revoked: 2 })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionsQueryKey })
  })

  it('não guarda as senhas no cache de mutações', async () => {
    post.mockResolvedValueOnce({ data: { revoked: 0 } })
    const { wrapper, queryClient } = createHookWrapper()
    const { result, unmount } = renderHook(() => useChangePassword(), {
      wrapper,
    })

    await act(() =>
      result.current.mutateAsync({
        currentPassword: 'senha-antiga-77',
        newPassword: 'senha-nova-bem-longa',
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
    expect(variables).not.toContain('senha-antiga-77')
    expect(variables).not.toContain('senha-nova-bem-longa')
  })
})
