import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { projectItem } from '@/testing/project-fixtures'

import { listProjects } from './projects.service'

vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn() } }))
const get = vi.mocked(api.get)

describe('projects.service', () => {
  beforeEach(() => get.mockReset())

  it('lista os projetos da empresa', async () => {
    get.mockResolvedValueOnce({ data: { projects: [projectItem()] } })
    await expect(listProjects('c 1')).resolves.toEqual([projectItem()])
    expect(get).toHaveBeenCalledWith('/companies/c%201/projects')
  })
})
