import { describe, expect, it } from 'vitest'

import { ROLE_CATALOG } from '@capricorn/agents'

import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { ListRoles } from './list-roles.use-case.js'

const companyRole = (id: string, companyId: string, createdAt: string) => ({
  id,
  companyId,
  sector: 'marketing' as const,
  title: `Função ${id}`,
  summary: 'Resumo.',
  responsibilities: ['Faz algo'],
  tools: ['Read'],
  starterSkills: [],
  canLeadSquad: false,
  createdByUserId: 'u1',
  createdAt: new Date(createdAt),
})

describe('ListRoles', () => {
  it('catálogo contratável primeiro, depois as da empresa por createdAt', async () => {
    const repos = createInMemoryAgentRepositories()
    await repos.agentRoles.create(
      companyRole('r-2', 'acme', '2026-11-02T00:00:00Z'),
    )
    await repos.agentRoles.create(
      companyRole('r-1', 'acme', '2026-11-01T00:00:00Z'),
    )
    await repos.agentRoles.create(
      companyRole('r-beta', 'beta', '2026-11-01T00:00:00Z'),
    )

    const roles = await new ListRoles(repos).execute({ companyId: 'acme' })

    const catalog = ROLE_CATALOG.filter((r) => r.hireable)
    expect(roles.map((r) => r.id)).toEqual([
      ...catalog.map((r) => r.id),
      'r-1',
      'r-2',
    ])
    expect(roles.some((r) => r.id === 'board.director')).toBe(false)
    expect(roles[0]).toEqual({ ...catalog[0], origin: 'catalog' })
    expect(roles.at(-1)).toEqual({
      id: 'r-2',
      sector: 'marketing',
      title: 'Função r-2',
      summary: 'Resumo.',
      responsibilities: ['Faz algo'],
      tools: ['Read'],
      starterSkills: [],
      canLeadSquad: false,
      hireable: true,
      origin: 'company',
    })
  })
})
