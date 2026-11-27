import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'

import {
  createRole,
  drawHire,
  hireAgent,
  listRoles,
  listTeams,
} from './agents.service'

vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

const newRole = {
  title: 'Analista de CRM',
  sector: 'marketing' as const,
  summary: 'Cuida da base.',
  responsibilities: ['Segmentos'],
  tools: ['Read'],
  starterSkills: [],
  canLeadSquad: false,
}

describe('agents.service', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
  })

  it('lista as funções da empresa', async () => {
    get.mockResolvedValueOnce({ data: { roles: [{ id: 'r1' }] } })
    await expect(listRoles('c 1')).resolves.toEqual([{ id: 'r1' }])
    expect(get).toHaveBeenCalledWith('/companies/c%201/roles')
  })

  it('cria uma função da empresa', async () => {
    post.mockResolvedValueOnce({ data: { role: { id: 'r2' } } })
    await expect(createRole('c1', newRole)).resolves.toEqual({ id: 'r2' })
    expect(post).toHaveBeenCalledWith('/companies/c1/roles', newRole)
  })

  it('sorteia quem vai chegar', async () => {
    post.mockResolvedValueOnce({ data: { name: 'Iara' } })
    await expect(drawHire('c1', 'marketing.x')).resolves.toEqual({
      name: 'Iara',
    })
    expect(post).toHaveBeenCalledWith('/companies/c1/hires/draw', {
      roleId: 'marketing.x',
    })
  })

  it('lista equipes, squads e agentes', async () => {
    get.mockResolvedValueOnce({ data: { teams: [{ id: 't1' }] } })
    await expect(listTeams('c1')).resolves.toEqual([{ id: 't1' }])
    expect(get).toHaveBeenCalledWith('/companies/c1/teams')
  })

  it('contrata', async () => {
    const agent = { id: 'a1', name: 'Iara', squadId: 's1' }
    post.mockResolvedValueOnce({ data: { agent } })
    const input = {
      roleId: 'r1',
      name: 'Iara',
      iconFace: 3,
      iconScheme: 'a' as const,
      personality: {
        tone: 'warm' as const,
        pace: 'concise' as const,
        stance: 'cautious' as const,
        reporting: 'bullets' as const,
        blurb: 'x',
      },
      squad: { id: 's1' },
    }
    await expect(hireAgent('c1', input)).resolves.toEqual(agent)
    expect(post).toHaveBeenCalledWith('/companies/c1/agents', input)
  })
})
