import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'

import {
  createRunnerRequest,
  getMyRunner,
  getRunnerRequest,
} from './runner.service'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

describe('runner.service', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
  })

  it('busca o runner ligado da pessoa', async () => {
    const runner = { id: 'r1', name: 'MacBook da Ana', online: true as const }
    get.mockResolvedValueOnce({ data: { runner } })
    await expect(getMyRunner('c 1')).resolves.toEqual(runner)
    expect(get).toHaveBeenCalledWith('/companies/c%201/runner')
  })

  it('sem runner ligado devolve null', async () => {
    get.mockResolvedValueOnce({ data: { runner: null } })
    await expect(getMyRunner('c1')).resolves.toBeNull()
  })

  it('cria o pedido ao runner e devolve o id', async () => {
    post.mockResolvedValueOnce({ data: { id: 'rq1' } })
    await expect(
      createRunnerRequest('c 1', { kind: 'inspect', path: '~/code/web' }),
    ).resolves.toBe('rq1')
    expect(post).toHaveBeenCalledWith('/companies/c%201/runner/requests', {
      kind: 'inspect',
      path: '~/code/web',
    })
  })

  it('consulta o pedido', async () => {
    const view = {
      id: 'rq 1',
      kind: 'pick' as const,
      status: 'pending' as const,
      result: null,
      error: null,
    }
    get.mockResolvedValueOnce({ data: view })
    await expect(getRunnerRequest('c1', 'rq 1')).resolves.toEqual(view)
    expect(get).toHaveBeenCalledWith('/companies/c1/runner/requests/rq%201')
  })
})
