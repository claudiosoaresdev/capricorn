import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_PROJECT_PERMISSIONS } from '@capricorn/agents'

import { api } from '@/lib/api/client'
import { projectItem } from '@/testing/project-fixtures'

import { createProject, listProjects } from './projects.service'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

describe('projects.service', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
  })

  it('lista os projetos da empresa', async () => {
    get.mockResolvedValueOnce({ data: { projects: [projectItem()] } })
    await expect(listProjects('c 1')).resolves.toEqual([projectItem()])
    expect(get).toHaveBeenCalledWith('/companies/c%201/projects')
  })

  it('abre a pasta como projeto', async () => {
    const created = { id: 'p9', name: 'web', linkRequestId: 'rq9' }
    post.mockResolvedValueOnce({ data: created })
    const input = {
      name: 'web',
      path: '~/code/web',
      permissions: DEFAULT_PROJECT_PERMISSIONS,
    }
    await expect(createProject('c 1', input)).resolves.toEqual(created)
    expect(post).toHaveBeenCalledWith('/companies/c%201/projects', input)
  })
})
