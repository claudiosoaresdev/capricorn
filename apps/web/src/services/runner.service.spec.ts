import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'

import { getMyRunner } from './runner.service'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn() } }))
const get = vi.mocked(api.get)

describe('runner.service', () => {
  beforeEach(() => get.mockReset())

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
})
