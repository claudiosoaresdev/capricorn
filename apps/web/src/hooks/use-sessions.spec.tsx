import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import {
  sessionsQueryKey,
  useRenameSession,
  useRevokeOtherSessions,
  useRevokeSession,
  useSessions,
} from './use-sessions'

vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))
const get = vi.mocked(api.get)
const patch = vi.mocked(api.patch)
const del = vi.mocked(api.delete)

const sessions = [
  {
    id: 's1',
    deviceName: 'Chrome no macOS',
    deviceKind: 'desktop',
    lastUsedAt: '2026-11-25T18:00:00.000Z',
    current: true,
  },
]

describe('useSessions', () => {
  beforeEach(() => {
    get.mockReset()
    patch.mockReset()
    del.mockReset()
  })

  it('GET /auth/sessions devolve a lista', async () => {
    get.mockResolvedValueOnce({ data: { sessions } })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useSessions(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(sessions))
    expect(get).toHaveBeenCalledWith('/auth/sessions')
  })

  it('renomear: PATCH com o nome e recarrega a lista', async () => {
    patch.mockResolvedValueOnce({ status: 204 })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useRenameSession(), { wrapper })

    await act(() =>
      result.current.mutateAsync({ id: 's 2', deviceName: 'Mac mini' }),
    )

    expect(patch).toHaveBeenCalledWith('/auth/sessions/s%202', {
      deviceName: 'Mac mini',
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionsQueryKey })
  })

  it('desconectar um: DELETE /auth/sessions/:id e recarrega', async () => {
    del.mockResolvedValueOnce({ status: 204 })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useRevokeSession(), { wrapper })

    await act(() => result.current.mutateAsync('s2'))

    expect(del).toHaveBeenCalledWith('/auth/sessions/s2')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionsQueryKey })
  })

  it('desconectar os outros: ?scope=others e devolve {revoked}', async () => {
    del.mockResolvedValueOnce({ data: { revoked: 2 } })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useRevokeOtherSessions(), { wrapper })

    let revoked: unknown
    await act(async () => {
      revoked = await result.current.mutateAsync()
    })

    expect(del).toHaveBeenCalledWith('/auth/sessions', {
      params: { scope: 'others' },
    })
    expect(revoked).toEqual({ revoked: 2 })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionsQueryKey })
  })
})
