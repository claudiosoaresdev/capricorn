import { describe, expect, it } from 'vitest'

import type { Personality } from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'

import { abilityOf, seedAgent, seedSquad } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { ConflictError, UnprocessableError } from '../errors.js'
import { HireAgent, type HireAgentInput } from './hire-agent.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')

const personality: Personality = {
  tone: 'warm',
  pace: 'detailed',
  stance: 'bold',
  reporting: 'narrative',
  blurb: '“Fala com calma.”',
}

function setup() {
  const repos = createInMemoryAgentRepositories()
  const audit = new RecordingAuditLog()
  const useCase = new HireAgent({
    ...repos,
    audit,
    clock: { now: () => NOW },
    ids: { next: () => 'agent-new' },
  })
  return { repos, audit, useCase }
}

const hire = (useCase: HireAgent, overrides: Partial<HireAgentInput> = {}) =>
  useCase.execute({
    ability: abilityOf('admin'),
    companyId: 'acme',
    userId: 'u1',
    roleId: 'technology.qa',
    name: 'Iara',
    iconFace: 7,
    iconScheme: 'b',
    personality,
    squad: { newName: 'Core' },
    ...overrides,
  })

describe('HireAgent', () => {
  it('hire creates the squad when newName is given and the agent is recruit with haiku-5.5', async () => {
    const { repos, audit, useCase } = setup()

    const hired = await hire(useCase)

    const squad = [...repos.data.squads.values()][0]!
    expect(hired).toEqual({ id: 'agent-new', name: 'Iara', squadId: squad.id })
    expect(squad).toMatchObject({
      companyId: 'acme',
      name: 'Core',
      createdByUserId: 'u1',
    })
    expect([...repos.data.teams.values()]).toEqual([
      expect.objectContaining({ companyId: 'acme', sector: 'technology' }),
    ])
    expect(repos.data.agents.get('agent-new')).toEqual({
      id: 'agent-new',
      companyId: 'acme',
      name: 'Iara',
      rank: 'recruit',
      iconFace: 7,
      iconScheme: 'b',
      sector: 'technology',
      roleId: 'technology.qa',
      personality,
      modelId: 'haiku-5.5',
      workModelId: 'haiku-5.5',
      squadId: squad.id,
      hiredAt: NOW,
      hiredByUserId: 'u1',
    })
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'person',
        actorId: 'u1',
        action: 'agent.hired',
        subjectType: 'Agent',
        subjectId: 'agent-new',
        outcome: 'success',
        metadata: { roleId: 'technology.qa', squadId: squad.id },
      },
    ])
  })

  it('contrata num squad existente do setor da função', async () => {
    const { repos, useCase } = setup()
    seedSquad(repos, { id: 'sq-core', name: 'Core', sector: 'technology' })

    const hired = await hire(useCase, { squad: { id: 'sq-core' } })

    expect(hired.squadId).toBe('sq-core')
    expect(repos.data.squads.size).toBe(1)
  })

  it('contrata com função própria da empresa, no setor dela', async () => {
    const { repos, useCase } = setup()
    await repos.agentRoles.create({
      id: 'r-seo',
      companyId: 'acme',
      sector: 'marketing',
      title: 'SEO',
      summary: 'Busca.',
      responsibilities: ['Audita'],
      tools: [],
      starterSkills: [],
      canLeadSquad: false,
      createdByUserId: 'u1',
      createdAt: NOW,
    })

    await hire(useCase, { roleId: 'r-seo', squad: { newName: 'Growth' } })

    expect(repos.data.agents.get('agent-new')).toMatchObject({
      sector: 'marketing',
      roleId: 'r-seo',
    })
  })

  it('junta os espaços de dentro do nome antes de gravar', async () => {
    const { repos, useCase } = setup()

    const hired = await hire(useCase, { name: '  Ana   Clara ' })

    expect(hired.name).toBe('Ana Clara')
    expect(repos.data.agents.get('agent-new')?.name).toBe('Ana Clara')
  })

  it('junta os espaços de dentro do nome do squad novo antes de gravar', async () => {
    const { repos, useCase } = setup()

    await hire(useCase, { squad: { newName: '  Squad   Core ' } })

    const squad = [...repos.data.squads.values()][0]!
    expect(squad.name).toBe('Squad Core')
  })

  it('hire without squad → 422 squad_required', async () => {
    const { repos, useCase } = setup()

    const attempt = hire(useCase, { squad: undefined })

    await expect(attempt).rejects.toThrow(UnprocessableError)
    await expect(attempt).rejects.toMatchObject({ code: 'squad_required' })
    expect(repos.data.agents.size).toBe(0)
  })

  it.each([
    ['de outro setor', 'sq-mkt'],
    ['de outra empresa', 'sq-beta'],
    ['inexistente', 'nada'],
  ])('hire with squad %s → 422 squad_required', async (_label, squadId) => {
    const { repos, audit, useCase } = setup()
    seedSquad(repos, { id: 'sq-mkt', name: 'Growth', sector: 'marketing' })
    seedSquad(repos, {
      id: 'sq-beta',
      name: 'Core',
      sector: 'technology',
      companyId: 'beta',
    })

    const attempt = hire(useCase, { squad: { id: squadId } })

    await expect(attempt).rejects.toMatchObject({ code: 'squad_required' })
    expect(repos.data.agents.size).toBe(0)
    expect(audit.events).toEqual([])
  })

  it('hire with "  iara" when Iara exists → 409 name_taken', async () => {
    const { repos, useCase } = setup()
    seedAgent(repos, { id: 'a-iara', name: 'Iara' })

    const attempt = hire(useCase, { name: '  iara' })

    await expect(attempt).rejects.toThrow(ConflictError)
    await expect(attempt).rejects.toMatchObject({
      code: 'name_taken',
      message: 'Já existe um agente ativo com esse nome.',
    })
    expect(repos.data.squads.size).toBe(0)
  })

  it('hire named Capri → 409 name_taken', async () => {
    const { useCase } = setup()

    await expect(hire(useCase, { name: ' CAPRI ' })).rejects.toMatchObject({
      code: 'name_taken',
    })
  })

  it('hire racing NameTakenError from repo → 409 name_taken', async () => {
    const { repos, useCase } = setup()
    // outra contratação gravou Iara entre a checagem e o `hire`
    repos.agents.listNameKeys = async () => []
    seedAgent(repos, { id: 'a-iara', name: 'Iara' })

    const attempt = hire(useCase)

    await expect(attempt).rejects.toMatchObject({
      code: 'name_taken',
      message: 'Já existe um agente ativo com esse nome.',
    })
    expect(repos.data.squads.size).toBe(0)
    expect(repos.data.agents.size).toBe(1)
  })

  it('squad novo com nome em uso → 409 squad_name_taken, sem gravar nada', async () => {
    const { repos, audit, useCase } = setup()
    seedSquad(repos, { id: 'sq-mkt', name: 'Core', sector: 'marketing' })

    const attempt = hire(useCase)

    await expect(attempt).rejects.toThrow(ConflictError)
    await expect(attempt).rejects.toMatchObject({
      code: 'squad_name_taken',
      message: 'Já existe um squad com esse nome.',
    })
    expect(repos.data.agents.size).toBe(0)
    expect(repos.data.teams.size).toBe(1)
    expect(audit.events).toEqual([])
  })

  it('erro inesperado do repositório segue adiante', async () => {
    const { repos, useCase } = setup()
    const boom = new Error('banco fora')
    repos.agents.hire = async () => {
      throw boom
    }

    await expect(hire(useCase)).rejects.toBe(boom)
  })

  it('função desconhecida → 404 not_found', async () => {
    const { useCase } = setup()

    await expect(hire(useCase, { roleId: 'nada' })).rejects.toMatchObject({
      code: 'not_found',
    })
  })

  it('membro não contrata', async () => {
    const { repos, useCase } = setup()

    const attempt = hire(useCase, { ability: abilityOf('member') })

    await expect(attempt).rejects.toThrow(AuthError)
    await expect(attempt).rejects.toMatchObject({
      code: 'forbidden',
      message: 'Só Dono e Admin contratam agentes.',
    })
    expect(repos.data.agents.size).toBe(0)
  })
})
