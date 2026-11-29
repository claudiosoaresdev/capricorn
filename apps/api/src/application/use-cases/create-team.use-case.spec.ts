import { describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'

import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { ConflictError } from '../errors.js'
import { CreateTeam } from './create-team.use-case.js'

function setup() {
  const repos = createInMemoryAgentRepositories()
  const audit = new RecordingAuditLog()
  const useCase = new CreateTeam({ ...repos, audit })
  const create = (
    role: 'owner' | 'admin' | 'member',
    sector = 'finance' as const,
  ) =>
    useCase.execute({
      ability: abilityOf(role),
      companyId: 'acme',
      userId: 'user-ana',
      sector,
    })
  return { repos, audit, create }
}

describe('CreateTeam', () => {
  it('member gets 403 on every mutation without writing', async () => {
    const { repos, audit, create } = setup()

    await expect(create('member')).rejects.toEqual(
      new AuthError('forbidden', 'Só Dono e Admin mudam equipes e squads.'),
    )
    expect(repos.data.teams.size).toBe(0)
    expect(audit.events).toEqual([])
  })

  it.each(['owner', 'admin'] as const)(
    '%s creates the team, gets its view and audits team.created',
    async (role) => {
      const { audit, create } = setup()

      const team = await create(role)

      expect(team).toEqual({
        id: expect.any(String),
        sector: 'finance',
        label: 'Financeiro',
        squads: [],
      })
      expect(audit.events).toEqual([
        {
          companyId: 'acme',
          actorType: 'person',
          actorId: 'user-ana',
          action: 'team.created',
          subjectType: 'Team',
          subjectId: team.id,
          outcome: 'success',
          metadata: { sector: 'finance' },
        },
      ])
    },
  )

  it('second team for the sector → 409 team_exists', async () => {
    const { audit, create } = setup()
    await create('owner')
    audit.events.length = 0

    await expect(create('admin')).rejects.toEqual(
      new ConflictError('team_exists', 'Já existe uma equipe de Financeiro.'),
    )
    expect(audit.events).toEqual([])
  })

  it('unexpected errors from the repository pass through', async () => {
    const { repos, create } = setup()
    repos.teams.createTeam = async () => {
      throw new Error('boom')
    }

    await expect(create('owner')).rejects.toThrow('boom')
  })
})
