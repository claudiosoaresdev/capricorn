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
})
