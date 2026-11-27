import { describe, expect, it } from 'vitest'

import type { Personality } from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'
import { NameTakenError } from '@capricorn/database'

import { abilityOf, seedAgent } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { ConflictError, UnprocessableError } from '../errors.js'
import { UpdateAgent, type UpdateAgentInput } from './update-agent.use-case.js'

const personality: Personality = {
  tone: 'warm',
  pace: 'detailed',
  stance: 'bold',
  reporting: 'narrative',
  blurb: '“Fala com calma.”',
}

const calmer: Personality = {
  ...personality,
  stance: 'cautious',
  blurb: '“Pensa antes.”',
}

function setup() {
  const repos = createInMemoryAgentRepositories()
  const audit = new RecordingAuditLog()
  const useCase = new UpdateAgent({
    ...repos,
    audit,
    users: { findById: async () => null },
  })
  seedAgent(repos, {
    id: 'agent-1',
    name: 'Iara',
    roleId: 'technology.qa',
    sector: 'technology',
    personality,
    modelId: 'haiku-5.5',
    workModelId: 'haiku-5.5',
  })
  seedAgent(repos, { id: 'agent-2', name: 'Rui', roleId: 'technology.qa' })
  seedAgent(repos, {
    id: 'capri-1',
    name: 'Capri',
    rank: 'legend',
    roleId: 'board.director',
    sector: 'board',
    modelId: 'sonnet-5.5',
    workModelId: 'sonnet-5.5',
  })
  return { repos, audit, useCase }
}

const update = (
  useCase: UpdateAgent,
  patch: UpdateAgentInput['patch'],
  overrides: Partial<UpdateAgentInput> = {},
) =>
  useCase.execute({
    ability: abilityOf('admin'),
    companyId: 'acme',
    userId: 'u1',
    agentId: 'agent-1',
    patch,
    ...overrides,
  })

const event = (action: string, metadata: object, subjectId = 'agent-1') => ({
  companyId: 'acme',
  actorType: 'person',
  actorId: 'u1',
  action,
  subjectType: 'Agent',
  subjectId,
  outcome: 'success',
  metadata,
})

describe('UpdateAgent', () => {
  it('member patch → 403', async () => {
    const { repos, useCase } = setup()

    await expect(
      update(useCase, { name: 'Lia' }, { ability: abilityOf('member') }),
    ).rejects.toEqual(
      new AuthError('forbidden', 'Só Dono e Admin editam esta ficha.'),
    )
    expect(repos.data.agents.get('agent-1')!.name).toBe('Iara')
  })

  it('agent of another company → 404', async () => {
    const { repos, useCase } = setup()
    seedAgent(repos, { id: 'agent-beta', name: 'Beta', companyId: 'beta' })

    await expect(
      update(useCase, { name: 'Lia' }, { agentId: 'agent-beta' }),
    ).rejects.toEqual(new AuthError('not_found', 'Agente não encontrado.'))
  })

  it('patch name to existing (case-insensitive) → 409 name_taken', async () => {
    const { repos, audit, useCase } = setup()

    for (const name of ['  rui ', 'RUI', 'capri']) {
      await expect(update(useCase, { name })).rejects.toEqual(
        new ConflictError(
          'name_taken',
          'Já existe um agente ativo com esse nome.',
        ),
      )
    }
    expect(repos.data.agents.get('agent-1')!.name).toBe('Iara')
    expect(audit.events).toEqual([])
  })

  it('repo racing NameTakenError → 409 name_taken; other errors pass through', async () => {
    const { repos, useCase } = setup()
    const boom = new Error('db down')
    let error: Error = new NameTakenError()
    repos.agents.update = async () => {
      throw error
    }

    await expect(update(useCase, { name: 'Lia' })).rejects.toBeInstanceOf(
      ConflictError,
    )
    error = boom
    await expect(update(useCase, { name: 'Lia' })).rejects.toBe(boom)
  })

  it('patch Capri name → 422 name_fixed', async () => {
    const { useCase } = setup()

    await expect(
      update(useCase, { name: 'Caprinha' }, { agentId: 'capri-1' }),
    ).rejects.toEqual(
      new UnprocessableError('name_fixed', 'A Capri tem nome fixo.'),
    )
  })

  it('renames with tidy name and writes agent.renamed; same name is a no-op', async () => {
    const { repos, audit, useCase } = setup()

    const detail = await update(useCase, { name: '  Iara   Lima ' })
    await update(useCase, { name: 'Iara Lima' })
    await update(useCase, { name: 'Capri' }, { agentId: 'capri-1' })

    expect(detail.name).toBe('Iara Lima')
    expect(repos.data.agents.get('agent-1')!.name).toBe('Iara Lima')
    expect(audit.events).toEqual([
      event('agent.renamed', { from: 'Iara', to: 'Iara Lima' }),
    ])
  })

  it('renaming only the case of its own name is allowed', async () => {
    const { audit, useCase } = setup()

    const detail = await update(useCase, { name: 'IARA' })

    expect(detail.name).toBe('IARA')
    expect(audit.events).toHaveLength(1)
  })

  it('patch modelId opus on recruit → 422 model_above_rank', async () => {
    const { repos, audit, useCase } = setup()

    for (const patch of [
      { modelId: 'opus-5.5' },
      { workModelId: 'sonnet-5.5', name: 'Lia' },
    ]) {
      await expect(update(useCase, patch)).rejects.toEqual(
        new UnprocessableError(
          'model_above_rank',
          'Modelo acima do rank de Iara.',
        ),
      )
    }
    expect(repos.data.agents.get('agent-1')).toMatchObject({
      name: 'Iara',
      modelId: 'haiku-5.5',
      workModelId: 'haiku-5.5',
    })
    expect(audit.events).toEqual([])
  })

  it('patch models within the rank writes agent.model_changed per changed field', async () => {
    const { audit, useCase } = setup()

    const detail = await update(
      useCase,
      { modelId: 'opus-5.5', workModelId: 'haiku-5.5' },
      { agentId: 'capri-1' },
    )
    await update(useCase, { modelId: 'haiku-5.5', workModelId: 'haiku-5.5' })

    expect(detail).toMatchObject({
      modelId: 'opus-5.5',
      workModelId: 'haiku-5.5',
    })
    expect(audit.events).toEqual([
      event(
        'agent.model_changed',
        { field: 'modelId', from: 'sonnet-5.5', to: 'opus-5.5' },
        'capri-1',
      ),
      event(
        'agent.model_changed',
        { field: 'workModelId', from: 'sonnet-5.5', to: 'haiku-5.5' },
        'capri-1',
      ),
    ])
  })

  it('patch personality writes agent.personality_changed', async () => {
    const { repos, audit, useCase } = setup()

    const detail = await update(useCase, { personality: calmer })
    await update(useCase, { personality: calmer })

    expect(detail.personality).toEqual(calmer)
    expect(repos.data.agents.get('agent-1')!.personality).toEqual(calmer)
    expect(audit.events).toEqual([
      event('agent.personality_changed', { from: personality, to: calmer }),
    ])
  })

  it('empty patch changes nothing and returns the detail', async () => {
    const { audit, useCase } = setup()

    const detail = await update(useCase, {})

    expect(detail).toMatchObject({ id: 'agent-1', name: 'Iara', canEdit: true })
    expect(audit.events).toEqual([])
  })
})
