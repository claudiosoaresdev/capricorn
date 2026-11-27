import { describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'

import { seedAgent } from '../../testing/hiring-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { ListAgentEvents } from './list-agent-events.use-case.js'

function setup() {
  const audit = new RecordingAuditLog()
  const repos = createInMemoryAgentRepositories({ audit })
  seedAgent(repos, { id: 'agent-1', name: 'Iara' })
  seedAgent(repos, { id: 'capri-1', name: 'Capri' })
  seedAgent(repos, { id: 'agent-beta', name: 'Beta', companyId: 'beta' })
  const lookups: string[] = []
  const useCase = new ListAgentEvents({
    ...repos,
    users: {
      findById: async (id) => {
        lookups.push(id)
        return id === 'u1' ? { name: 'Ana' } : null
      },
    },
  })
  const record = (
    action: string,
    actor: { actorType: 'person' | 'agent' | 'system'; actorId?: string },
    metadata?: Record<string, unknown>,
  ) =>
    audit.record({
      companyId: 'acme',
      ...actor,
      action,
      subjectType: 'Agent',
      subjectId: 'agent-1',
      outcome: 'success',
      ...(metadata && { metadata }),
    })
  return { audit, record, lookups, useCase }
}

describe('ListAgentEvents', () => {
  it('lists the agent audit events newest first with the actor name', async () => {
    const { record, lookups, useCase } = setup()
    await record(
      'agent.hired',
      { actorType: 'person', actorId: 'u1' },
      {
        roleId: 'technology.qa',
      },
    )
    await record(
      'agent.renamed',
      { actorType: 'person', actorId: 'u1' },
      {
        from: 'Iara',
        to: 'Iara Lima',
      },
    )
    await record('agent.profile_updated', {
      actorType: 'agent',
      actorId: 'capri-1',
    })
    await record('agent.model_changed', {
      actorType: 'person',
      actorId: 'u-gone',
    })
    await record('agent.rank_changed', { actorType: 'system' })
    await record('agent.ghost', { actorType: 'agent', actorId: 'nope' })

    const items = await useCase.execute({
      companyId: 'acme',
      agentId: 'agent-1',
      limit: 50,
    })

    expect(items).toEqual([
      {
        action: 'agent.ghost',
        actorName: null,
        at: expect.any(Date),
        metadata: null,
      },
      {
        action: 'agent.rank_changed',
        actorName: null,
        at: expect.any(Date),
        metadata: null,
      },
      {
        action: 'agent.model_changed',
        actorName: null,
        at: expect.any(Date),
        metadata: null,
      },
      {
        action: 'agent.profile_updated',
        actorName: 'Capri',
        at: expect.any(Date),
        metadata: null,
      },
      {
        action: 'agent.renamed',
        actorName: 'Ana',
        at: expect.any(Date),
        metadata: { from: 'Iara', to: 'Iara Lima' },
      },
      {
        action: 'agent.hired',
        actorName: 'Ana',
        at: expect.any(Date),
        metadata: { roleId: 'technology.qa' },
      },
    ])
    expect(items[0]!.at.getTime()).toBeGreaterThan(items[5]!.at.getTime())
    // cada pessoa é buscada uma vez só
    expect(lookups.sort()).toEqual(['u-gone', 'u1'])
  })

  it('agent of another company → 404', async () => {
    const { useCase } = setup()

    await expect(
      useCase.execute({ companyId: 'acme', agentId: 'agent-beta', limit: 50 }),
    ).rejects.toEqual(new AuthError('not_found', 'Agente não encontrado.'))
  })
})
