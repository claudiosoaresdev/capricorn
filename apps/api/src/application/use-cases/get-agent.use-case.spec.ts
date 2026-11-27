import { describe, expect, it } from 'vitest'

import {
  EMPTY_PROFILE,
  findCatalogRole,
  modelsForRank,
  type Personality,
} from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import { agentIconFor } from '@capricorn/design-tokens'

import { abilityOf, seedAgent, seedSquad } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { GetAgent } from './get-agent.use-case.js'

const HIRED_AT = new Date('2026-11-27T12:00:00Z')

const personality: Personality = {
  tone: 'warm',
  pace: 'detailed',
  stance: 'bold',
  reporting: 'narrative',
  blurb: '“Fala com calma.”',
}

const people = new Map([['u1', { name: 'Ana' }]])

function setup() {
  const repos = createInMemoryAgentRepositories()
  const useCase = new GetAgent({
    ...repos,
    users: { findById: async (id) => people.get(id) ?? null },
  })
  return { repos, useCase }
}

const capri = {
  id: 'capri-1',
  name: 'Capri',
  rank: 'legend',
  rankLocked: true,
  roleId: 'board.director',
  sector: 'board',
  modelId: 'sonnet-5.5',
  workModelId: 'sonnet-5.5',
} as const

describe('GetAgent', () => {
  it('get agent of another company → 404', async () => {
    const { repos, useCase } = setup()
    seedAgent(repos, { id: 'agent-beta', name: 'Iara', companyId: 'beta' })

    for (const agentId of ['agent-beta', 'nope']) {
      await expect(
        useCase.execute({
          ability: abilityOf('owner'),
          companyId: 'acme',
          agentId,
        }),
      ).rejects.toEqual(new AuthError('not_found', 'Agente não encontrado.'))
    }
  })

  it('get Capri resolves face via agentIconFor', async () => {
    const { repos, useCase } = setup()
    seedAgent(repos, capri)

    const detail = await useCase.execute({
      ability: abilityOf('owner'),
      companyId: 'acme',
      agentId: 'capri-1',
    })

    const icon = agentIconFor('capri-1')
    const role = findCatalogRole('board.director')!
    expect(detail).toEqual({
      id: 'capri-1',
      name: 'Capri',
      iconFace: icon.face,
      iconScheme: icon.scheme,
      rank: 'legend',
      rankLocked: true,
      role: {
        id: role.id,
        title: role.title,
        sector: 'board',
        summary: role.summary,
        responsibilities: role.responsibilities,
        canLeadSquad: role.canLeadSquad,
      },
      squad: null,
      personality: null,
      modelId: 'sonnet-5.5',
      workModelId: 'sonnet-5.5',
      models: modelsForRank('legend'),
      score: null,
      tasksDone: 0,
      hiredAt: new Date('2026-01-01T00:00:00Z'),
      hiredBy: null,
      memory: { profile: EMPTY_PROFILE, updatedAt: null },
      canEdit: true,
    })
  })

  it('hired agent with a company role, squad, hirer and memory', async () => {
    const { repos, useCase } = setup()
    seedSquad(repos, { id: 'sq-1', name: 'Core', sector: 'marketing' })
    repos.data.agentRoles.set('role-seo', {
      id: 'role-seo',
      companyId: 'acme',
      sector: 'marketing',
      title: 'Analista de SEO',
      summary: 'Faz o site aparecer.',
      responsibilities: ['Audita o site'],
      tools: ['Read'],
      starterSkills: [],
      canLeadSquad: false,
      createdByUserId: 'u1',
      createdAt: HIRED_AT,
    })
    const profile = { company: ['Vende café'], people: [], work: [] }
    seedAgent(repos, {
      id: 'agent-1',
      name: 'Iara',
      iconFace: 7,
      iconScheme: 'b',
      roleId: 'role-seo',
      sector: 'marketing',
      personality,
      modelId: 'haiku-5.5',
      workModelId: 'haiku-5.5',
      squadId: 'sq-1',
      hiredAt: HIRED_AT,
      hiredByUserId: 'u1',
      memoryProfile: profile,
      memoryProfileUpdatedAt: HIRED_AT,
    })

    const detail = await useCase.execute({
      ability: abilityOf('member'),
      companyId: 'acme',
      agentId: 'agent-1',
    })

    expect(detail).toMatchObject({
      iconFace: 7,
      iconScheme: 'b',
      rank: 'recruit',
      rankLocked: false,
      role: {
        id: 'role-seo',
        title: 'Analista de SEO',
        sector: 'marketing',
        summary: 'Faz o site aparecer.',
        responsibilities: ['Audita o site'],
        canLeadSquad: false,
      },
      squad: { id: 'sq-1', name: 'Core' },
      personality,
      modelId: 'haiku-5.5',
      models: modelsForRank('recruit'),
      hiredAt: HIRED_AT,
      hiredBy: { name: 'Ana' },
      memory: { profile, updatedAt: HIRED_AT },
      canEdit: false,
    })
  })

  it('role of another company or missing → null; no model → default of the rank; unknown hirer → null', async () => {
    const { repos, useCase } = setup()
    repos.data.agentRoles.set('role-beta', {
      id: 'role-beta',
      companyId: 'beta',
      sector: 'marketing',
      title: 'Da Beta',
      summary: 'x',
      responsibilities: ['x'],
      tools: [],
      starterSkills: [],
      canLeadSquad: false,
      createdByUserId: 'u9',
      createdAt: HIRED_AT,
    })
    seedAgent(repos, {
      id: 'a-1',
      name: 'Rui',
      rank: 'operator',
      roleId: 'role-beta',
      hiredByUserId: 'u-gone',
    })
    seedAgent(repos, { id: 'a-2', name: 'Lia', roleId: 'role-gone' })
    seedAgent(repos, { id: 'a-3', name: 'Téo' })

    const get = (agentId: string) =>
      useCase.execute({
        ability: abilityOf('admin'),
        companyId: 'acme',
        agentId,
      })

    expect(await get('a-1')).toMatchObject({
      role: null,
      modelId: 'sonnet-5.5',
      workModelId: 'sonnet-5.5',
      hiredBy: null,
      canEdit: true,
    })
    expect((await get('a-2')).role).toBeNull()
    expect((await get('a-3')).role).toBeNull()
  })

  it('unknown stored model falls back to the rank default; above-rank stays as stored', async () => {
    const { repos, useCase } = setup()
    seedAgent(repos, {
      id: 'a-old',
      name: 'Rui',
      rank: 'operator',
      modelId: 'gpt-9',
      workModelId: 'claude-2',
    })
    seedAgent(repos, {
      id: 'a-down',
      name: 'Lia',
      rank: 'recruit',
      modelId: 'opus-5.5',
      workModelId: 'sonnet-5.5',
    })

    const get = (agentId: string) =>
      useCase.execute({
        ability: abilityOf('owner'),
        companyId: 'acme',
        agentId,
      })

    expect(await get('a-old')).toMatchObject({
      modelId: 'sonnet-5.5',
      workModelId: 'sonnet-5.5',
    })
    expect(await get('a-down')).toMatchObject({
      modelId: 'opus-5.5',
      workModelId: 'sonnet-5.5',
    })
  })
})
