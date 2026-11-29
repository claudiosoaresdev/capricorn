import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'

import {
  getProjectPermissions,
  grantException,
  revokeException,
  setPermissionCell,
} from './project-permissions.service'

vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn() },
}))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)
const put = vi.mocked(api.put)

describe('project-permissions.service', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    put.mockReset()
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

  it('grava uma célula da matriz e devolve a tela recalculada', async () => {
    const view = { matrix: {}, exceptions: [], fallen: [] }
    put.mockResolvedValueOnce({ data: view })
    const input = { rank: 'RECRUIT', action: 'EDIT', level: 'allow' } as const
    await expect(setPermissionCell('c1', 'p 1', input)).resolves.toEqual(view)
    expect(put).toHaveBeenCalledWith(
      '/companies/c1/projects/p%201/permissions/matrix',
      input,
    )
  })

  it('dá uma exceção e devolve o id', async () => {
    post.mockResolvedValueOnce({ data: { id: 'e9' } })
    const input = { agentId: 'a1', action: 'PUSH' } as const
    await expect(grantException('c1', 'p1', input)).resolves.toEqual({
      id: 'e9',
    })
    expect(post).toHaveBeenCalledWith(
      '/companies/c1/projects/p1/permissions/exceptions',
      input,
    )
  })
})
