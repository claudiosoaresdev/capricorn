import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'

import { approve, listApprovals, reject, undo } from './approvals.service'

vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

describe('approvals.service', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
  })

  it('lista os pedidos de todos os projetos ao alcance', async () => {
    get.mockResolvedValueOnce({ data: { items: [], pendingCount: 0 } })
    await expect(listApprovals('c 1')).resolves.toEqual({
      items: [],
      pendingCount: 0,
    })
    expect(get).toHaveBeenCalledWith('/companies/c%201/approvals', {
      params: {},
    })
  })

  it('lista só os pedidos de um projeto', async () => {
    get.mockResolvedValueOnce({ data: { items: [], pendingCount: 0 } })
    await listApprovals('c1', 'p1')
    expect(get).toHaveBeenCalledWith('/companies/c1/approvals', {
      params: { projectId: 'p1' },
    })
  })

  it('aprova e devolve o pedido atualizado', async () => {
    post.mockResolvedValueOnce({ data: { approval: { id: 'ap1' } } })
    await expect(approve('c1', 'ap 1')).resolves.toEqual({ id: 'ap1' })
    expect(post).toHaveBeenCalledWith('/companies/c1/approvals/ap%201/approve')
  })

  it('aprova com o Sempre para (exceção no projeto)', async () => {
    post.mockResolvedValueOnce({ data: { approval: { id: 'ap1' } } })
    await approve('c1', 'ap1', true)
    expect(post).toHaveBeenCalledWith('/companies/c1/approvals/ap1/approve', {
      always: true,
    })
  })

  it('recusa com e sem motivo', async () => {
    post.mockResolvedValue({ data: { approval: { id: 'ap1' } } })
    await expect(reject('c1', 'ap1', 'Agora não')).resolves.toEqual({
      id: 'ap1',
    })
    expect(post).toHaveBeenCalledWith('/companies/c1/approvals/ap1/reject', {
      reason: 'Agora não',
    })
    await reject('c1', 'ap1')
    expect(post).toHaveBeenLastCalledWith(
      '/companies/c1/approvals/ap1/reject',
      {},
    )
  })

  it('desfaz a aprovação', async () => {
    post.mockResolvedValueOnce({ data: { approval: { id: 'ap1' } } })
    await expect(undo('c1', 'ap1')).resolves.toEqual({ id: 'ap1' })
    expect(post).toHaveBeenCalledWith('/companies/c1/approvals/ap1/undo')
  })
})
