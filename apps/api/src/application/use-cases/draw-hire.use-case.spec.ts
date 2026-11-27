import { describe, expect, it } from 'vitest'

import { findCatalogRole, reportSample } from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'

import { abilityOf, seedAgent } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { DrawHire } from './draw-hire.use-case.js'

function setup() {
  const repos = createInMemoryAgentRepositories()
  const useCase = new DrawHire({ ...repos, random: () => 0 })
  return { repos, useCase }
}

describe('DrawHire', () => {
  it('draw returns a free name and does not persist', async () => {
    const { repos, useCase } = setup()
    seedAgent(repos, { id: 'a-iara', name: 'Iara' })
    seedAgent(repos, { id: 'a-beta', name: 'Kim', companyId: 'beta' })
    const before = structuredClone(repos.data)

    const drawn = await useCase.execute({
      ability: abilityOf('admin'),
      companyId: 'acme',
      roleId: 'technology.qa',
    })

    // `random` 0 pega o primeiro livre do banco: Iara está tomada na Acme, Kim só na Beta.
    expect(drawn.name).toBe('Kim')
    expect(drawn.iconFace).toBe(1)
    expect(drawn.iconScheme).toBe('a')
    expect(drawn.modelId).toBe('haiku-5.5')
    expect(drawn.personality).toMatchObject({
      tone: 'direct',
      pace: 'concise',
      stance: 'cautious',
      reporting: 'bullets',
    })
    expect(drawn.reportSample).toBe(
      reportSample(drawn.personality, findCatalogRole('technology.qa')!),
    )
    expect(repos.data).toEqual(before)
  })

  it('sorteia para uma função própria da empresa', async () => {
    const { repos, useCase } = setup()
    await repos.agentRoles.create({
      id: 'r-seo',
      companyId: 'acme',
      sector: 'marketing',
      title: 'SEO',
      summary: 'Busca.',
      responsibilities: ['Audita o site'],
      tools: [],
      starterSkills: [],
      canLeadSquad: false,
      createdByUserId: 'u1',
      createdAt: new Date(),
    })

    const drawn = await useCase.execute({
      ability: abilityOf('owner'),
      companyId: 'acme',
      roleId: 'r-seo',
    })

    expect(drawn.reportSample).toContain('audita o site')
  })

  it.each([
    ['desconhecida', 'nada'],
    ['da Diretoria (não contratável)', 'board.director'],
    ['de outra empresa', 'r-beta'],
  ])('função %s → 404 not_found', async (_label, roleId) => {
    const { repos, useCase } = setup()
    await repos.agentRoles.create({
      id: 'r-beta',
      companyId: 'beta',
      sector: 'marketing',
      title: 'Beta',
      summary: 'Beta.',
      responsibilities: ['Algo'],
      tools: [],
      starterSkills: [],
      canLeadSquad: false,
      createdByUserId: 'u1',
      createdAt: new Date(),
    })

    const attempt = useCase.execute({
      ability: abilityOf('admin'),
      companyId: 'acme',
      roleId,
    })

    await expect(attempt).rejects.toMatchObject({ code: 'not_found' })
  })

  it('membro não sorteia', async () => {
    const { useCase } = setup()

    const attempt = useCase.execute({
      ability: abilityOf('member'),
      companyId: 'acme',
      roleId: 'technology.qa',
    })

    await expect(attempt).rejects.toThrow(AuthError)
    await expect(attempt).rejects.toMatchObject({ code: 'forbidden' })
  })
})
