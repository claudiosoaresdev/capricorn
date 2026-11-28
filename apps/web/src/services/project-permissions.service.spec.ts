import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'

import {
  getProjectPermissions,
  revokeException,
} from './project-permissions.service'

vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

describe('project-permissions.service', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
  })

  it('busca a matriz e as exceções do projeto', async () => {
    const view = { matrix: {}, exceptions: [], fallen: [] }
    get.mockResolvedValueOnce({ data: view })
    await expect(getProjectPermissions('c 1', 'p/1')).resolves.toEqual(view)
    expect(get).toHaveBeenCalledWith(
      '/companies/c%201/projects/p%2F1/permissions',
    )
  })

  it('revoga uma exceção', async () => {
    post.mockResolvedValueOnce({ data: undefined })
    await expect(revokeException('c1', 'p1', 'e 1')).resolves.toBeUndefined()
    expect(post).toHaveBeenCalledWith(
      '/companies/c1/projects/p1/permissions/exceptions/e%201/revoke',
    )
  })
})
