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
import { ConflictError, UnprocessableError } from '../errors.js'
import { CreateSquad } from './create-squad.use-case.js'

let repos: InMemoryAgentRepositories
let audit: RecordingAuditLog
let useCase: CreateSquad
let marketingTeamId: string

beforeEach(() => {
  repos = createInMemoryAgentRepositories()
  audit = new RecordingAuditLog()
  useCase = new CreateSquad({ ...repos, audit })
  seedTeamWorld(repos)
  marketingTeamId = repos.data.squads.get('launches')!.teamId
})

const create = (
  overrides: Partial<Parameters<CreateSquad['execute']>[0]> = {},
  role: Role = 'owner',
) =>
  useCase.execute({
    ability: abilityOf(role),
    companyId: 'acme',
    userId: 'user-ana',
    teamId: marketingTeamId,
    name: 'Social',
    memberIds: ['kim'],
    monthlyLimitUsd: null,
    ...overrides,
  })

const noWrites = () => {
  expect(repos.data.squads.size).toBe(4)
  expect(repos.data.agents.get('kim')!.squadId).toBe('launches')
  expect(audit.events).toEqual([])
}

describe('CreateSquad', () => {
  it('member gets 403 on every mutation without writing', async () => {
    await expect(create({}, 'member')).rejects.toEqual(
      new AuthError('forbidden', 'Só Dono e Admin mudam equipes e squads.'),
    )
    noWrites()
  })

  it('creates the squad with trimmed name, moves members, stores the limit and audits', async () => {
    await repos.spending.setLimit({
      companyId: 'acme',
      squadId: null,
      amountUsd: 100,
      userId: 'user-ana',
      now: new Date('2026-11-25T00:00:00Z'),
    })

    const { id } = await create(
      {
        name: '  Social   Media ',
        memberIds: ['kim', 'kim', 'vera'],
        monthlyLimitUsd: 40,
      },
      'admin',
    )

    expect(repos.data.squads.get(id)).toMatchObject({
      name: 'Social Media',
      teamId: marketingTeamId,
      createdByUserId: 'user-ana',
    })
    expect(repos.data.agents.get('kim')!.squadId).toBe(id)
    expect(repos.data.agents.get('vera')!.squadId).toBe(id)
    expect(await repos.spending.listLimits('acme')).toContainEqual({
      squadId: id,
      amountUsd: 40,
    })
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'person',
        actorId: 'user-ana',
        action: 'squad.created',
        subjectType: 'Squad',
        subjectId: id,
        outcome: 'success',
        metadata: {
          teamId: marketingTeamId,
          name: 'Social Media',
          memberIds: ['kim', 'vera'],
          monthlyLimitUsd: 40,
        },
      },
    ])
  })

  it('creates an empty squad without a limit', async () => {
    const { id } = await create({ memberIds: [] })

    expect(repos.data.squads.get(id)).toBeDefined()
    expect(await repos.spending.listLimits('acme')).toEqual([])
  })

  it('team of another company or unknown → 404', async () => {
    seedTeamWorld(repos)
    const betaTeam = repos.data.squads.get('beta-squad')!.teamId

    for (const teamId of [betaTeam, 'nada']) {
      await expect(create({ teamId })).rejects.toEqual(
        new AuthError('not_found', 'Equipe não encontrada.'),
      )
    }
    noWrites()
  })

  it('agent of another company or unknown → 404', async () => {
    for (const memberIds of [['beta-agent'], ['nada']]) {
      await expect(create({ memberIds })).rejects.toEqual(
        new AuthError('not_found', 'Agente não encontrado.'),
      )
    }
    noWrites()
  })

  it('squad with a member of another team → 422 squad_other_team', async () => {
    const other = new UnprocessableError(
      'squad_other_team',
      'Só squads da mesma equipe. Para mudar de setor, contrate na outra equipe.',
    )

    // Rui é da tecnologia, a Capri não tem squad
    await expect(create({ memberIds: ['kim', 'rui'] })).rejects.toEqual(other)
    await expect(create({ memberIds: ['capri'] })).rejects.toEqual(other)
    noWrites()
  })

  it('squad limit above company → 422 and nothing created', async () => {
    await repos.spending.setLimit({
      companyId: 'acme',
      squadId: null,
      amountUsd: 100,
      userId: 'user-ana',
      now: new Date('2026-11-25T00:00:00Z'),
    })

    await expect(create({ monthlyLimitUsd: 100.01 })).rejects.toMatchObject({
      code: 'limit_above_company',
      message: 'Não pode passar de US$ 100,00, o limite da empresa.',
    })
    noWrites()
  })

  it('squad name already in the company → 409 squad_name_taken, nothing written', async () => {
    await expect(create({ name: 'Conteúdo' })).rejects.toEqual(
      new ConflictError(
        'squad_name_taken',
        'Já existe um squad chamado Conteúdo.',
      ),
    )
    noWrites()
  })

  it('unexpected errors from the repository pass through', async () => {
    repos.teams.createSquad = async () => {
      throw new Error('boom')
    }

    await expect(create()).rejects.toThrow('boom')
  })
})
