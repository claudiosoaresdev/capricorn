import { beforeEach, describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'
import type { Role } from '@capricorn/authz'

import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { seedTeamWorld } from '../../testing/team-world.js'
import { UnprocessableError } from '../errors.js'
import {
  SetSquadLeader,
  type SetSquadLeaderInput,
} from './set-squad-leader.use-case.js'

let repos: InMemoryAgentRepositories
let audit: RecordingAuditLog
let useCase: SetSquadLeader

beforeEach(() => {
  repos = createInMemoryAgentRepositories()
  audit = new RecordingAuditLog()
  useCase = new SetSquadLeader({ ...repos, audit })
  seedTeamWorld(repos)
})

const set = (
  choice: SetSquadLeaderInput['choice'],
  overrides: Partial<SetSquadLeaderInput> = {},
  role: Role = 'owner',
) =>
  useCase.execute({
    ability: abilityOf(role),
    companyId: 'acme',
    userId: 'user-ana',
    squadId: 'launches',
    choice,
    ...overrides,
  })

const squadOf = (view: Awaited<ReturnType<typeof set>>) =>
  view.squads.find((s) => s.id === 'launches')!

describe('SetSquadLeader', () => {
  it('member gets 403 on every mutation without writing', async () => {
    await expect(
      set({ mode: 'manual', agentId: 'bia' }, {}, 'member'),
    ).rejects.toEqual(
      new AuthError('forbidden', 'Só Dono e Admin mudam equipes e squads.'),
    )
    expect(repos.data.squads.get('launches')!.leaderMode).toBeUndefined()
    expect(audit.events).toEqual([])
  })

  it('manual leader pins the agent, returns the team and audits from/to', async () => {
    const team = await set({ mode: 'manual', agentId: 'bia' }, {}, 'admin')

    expect(squadOf(team)).toMatchObject({
      leader: { id: 'bia' },
      leaderMode: 'manual',
    })
    expect(repos.data.squads.get('launches')).toMatchObject({
      leaderMode: 'manual',
      leaderId: 'bia',
      leaderSetByUserId: 'user-ana',
    })
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'person',
        actorId: 'user-ana',
        action: 'squad.leader_changed',
        subjectType: 'Squad',
        subjectId: 'launches',
        outcome: 'success',
        metadata: { from: 'iara', to: 'bia', mode: 'manual' },
      },
    ])
  })

  it('auto goes back to the computed leader and audits it', async () => {
    await set({ mode: 'manual', agentId: 'bia' })
    audit.events.length = 0

    const team = await set({ mode: 'auto' })

    expect(squadOf(team)).toMatchObject({
      leader: { id: 'iara' },
      leaderMode: 'auto',
    })
    expect(audit.events[0]).toMatchObject({
      metadata: { from: 'bia', to: 'iara', mode: 'auto' },
    })
  })

  it('a squad nobody can lead audits null leaders', async () => {
    await set({ mode: 'auto' }, { squadId: 'content' })

    expect(audit.events[0]).toMatchObject({
      subjectId: 'content',
      metadata: { from: null, to: null, mode: 'auto' },
    })
  })

  it('manual leader with a role that cannot lead → 422 role_cannot_lead', async () => {
    await expect(set({ mode: 'manual', agentId: 'kim' })).rejects.toEqual(
      new UnprocessableError('role_cannot_lead', 'A função de Kim não lidera.'),
    )
    expect(audit.events).toEqual([])
  })

  it('manual leader whose role disappeared cannot lead', async () => {
    repos.data.agents.get('bia')!.roleId = 'apagada'

    await expect(set({ mode: 'manual', agentId: 'bia' })).rejects.toMatchObject(
      {
        code: 'role_cannot_lead',
      },
    )
  })

  it('manual leader outside the squad → 422 not_squad_member', async () => {
    for (const agentId of ['vera', 'capri', 'nada']) {
      await expect(set({ mode: 'manual', agentId })).rejects.toEqual(
        new UnprocessableError(
          'not_squad_member',
          'Este agente não está neste squad.',
        ),
      )
    }
    expect(repos.data.squads.get('launches')!.leaderMode).toBeUndefined()
  })

  it('squad of another company or unknown → 404', async () => {
    for (const squadId of ['beta-squad', 'nada']) {
      await expect(set({ mode: 'auto' }, { squadId })).rejects.toEqual(
        new AuthError('not_found', 'Squad não encontrado.'),
      )
    }
  })
})
