import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { createHookWrapper } from '@/testing/providers'

import {
  invitesQueryKey,
  membersQueryKey,
  useChangeMemberRole,
  useCreateInvite,
  useInvites,
  useMembers,
  useRemoveMember,
  useRevokeInvite,
} from './use-company-people'
import { sessionQueryKey } from './use-session'

vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)
const patch = vi.mocked(api.patch)
const del = vi.mocked(api.delete)

const members = [
  {
    membershipId: 'm1',
    name: 'Ana Lima',
    email: 'ana@x.dev',
    role: 'owner',
    projectIds: [],
    isYou: true,
  },
]
const invites = [
  {
    inviteId: 'i1',
    email: 'bia@x.dev',
    role: 'member',
    projectIds: [],
    expiresAt: '2026-12-02T00:00:00.000Z',
  },
]

describe('pessoas e convites da empresa', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    patch.mockReset()
    del.mockReset()
  })

  it('useMembers: GET /companies/:id/memberships', async () => {
    get.mockResolvedValueOnce({ data: { members } })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useMembers('c 1'), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(members))
    expect(get).toHaveBeenCalledWith('/companies/c%201/memberships')
  })

  it('useInvites: GET dos pendentes; desligado não chama', async () => {
    get.mockResolvedValueOnce({ data: { invites } })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useInvites('c1', { enabled: true }), {
      wrapper,
    })
    await waitFor(() => expect(result.current.data).toEqual(invites))
    expect(get).toHaveBeenCalledWith('/companies/c1/invites')

    get.mockReset()
    renderHook(() => useInvites('c2', { enabled: false }), { wrapper })
    expect(get).not.toHaveBeenCalled()
  })

  it('trocar papel: PATCH {role} e recarrega pessoas e a sessão', async () => {
    patch.mockResolvedValueOnce({ status: 204 })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useChangeMemberRole('c1'), { wrapper })

    await act(() =>
      result.current.mutateAsync({ membershipId: 'm 2', role: 'admin' }),
    )

    expect(patch).toHaveBeenCalledWith('/companies/c1/memberships/m%202', {
      role: 'admin',
    })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: membersQueryKey('c1'),
    })
    // o próprio papel pode ter mudado: o /me manda nas permissões da tela
    expect(invalidate).toHaveBeenCalledWith({ queryKey: sessionQueryKey })
  })

  it('remover: DELETE do vínculo e recarrega pessoas', async () => {
    del.mockResolvedValueOnce({ status: 204 })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useRemoveMember('c1'), { wrapper })

    await act(() => result.current.mutateAsync('m2'))

    expect(del).toHaveBeenCalledWith('/companies/c1/memberships/m2')
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: membersQueryKey('c1'),
    })
  })

  it('convidar: POST com e-mail, papel e projetos; recarrega convites', async () => {
    post.mockResolvedValueOnce({ data: { inviteId: 'i2' } })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useCreateInvite('c1'), { wrapper })

    await act(() =>
      result.current.mutateAsync({ email: 'bia@x.dev', role: 'member' }),
    )

    expect(post).toHaveBeenCalledWith('/companies/c1/invites', {
      email: 'bia@x.dev',
      role: 'member',
      projectIds: [],
    })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: invitesQueryKey('c1'),
    })
  })

  it('revogar convite: DELETE e recarrega convites', async () => {
    del.mockResolvedValueOnce({ status: 204 })
    const { wrapper, queryClient } = createHookWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useRevokeInvite('c1'), { wrapper })

    await act(() => result.current.mutateAsync('i1'))

    expect(del).toHaveBeenCalledWith('/companies/c1/invites/i1')
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: invitesQueryKey('c1'),
    })
  })
})
