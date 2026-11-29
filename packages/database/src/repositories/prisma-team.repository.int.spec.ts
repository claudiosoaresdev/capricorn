import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { NOW, seedCompany, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { createPrismaAgentRepository } from './prisma-agent.repository.ts'
import { SquadNameTakenError } from './prisma-agent.repository.ts'
import {
  createPrismaTeamRepository,
  TeamExistsError,
} from './prisma-team.repository.ts'

const prisma = createTestPrisma()
const { teams } = createPrismaTeamRepository(prisma)
const { agents } = createPrismaAgentRepository(prisma)

const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000)

const hire = (
  id: string,
  name: string,
  sector: 'marketing' | 'technology',
  squad: { id: string } | { newName: string },
  hiredAt: Date,
) =>
  agents.hire({
    id,
    companyId: 'company-acme',
    name,
    iconFace: 1,
    iconScheme: 'a',
    sector,
    roleId: `${sector}.x`,
    personality: {
      tone: 'direct',
      pace: 'concise',
      stance: 'bold',
      reporting: 'narrative',
      blurb: '“Direto.”',
    },
    modelId: 'haiku-5.5',
    workModelId: 'haiku-5.5',
    hiredByUserId: 'user-ana',
    hiredAt,
    squad,
  })

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
  await seedCompany(prisma)
  await seedCompany(prisma, { id: 'company-beta', name: 'Beta' })
})
afterAll(() => prisma.$disconnect())

describe('teams.listTree', () => {
  it('nests squads and agents', async () => {
    const { squadId: launches } = await hire(
      'a-iara',
      'Iara',
      'marketing',
      { newName: 'Lançamentos' },
      minutes(0),
    )
    await hire('a-kim', 'Kim', 'marketing', { id: launches }, minutes(2))
    await hire('a-vera', 'Vera', 'marketing', { id: launches }, minutes(1))
    await hire('a-rook', 'Rook', 'technology', { newName: 'Core' }, minutes(3))

    const tree = await teams.listTree('company-acme')

    expect(tree).toStrictEqual([
      {
        id: expect.any(String),
        sector: 'marketing',
        createdAt: expect.any(Date),
        squads: [
          {
            id: launches,
            name: 'Lançamentos',
            createdAt: expect.any(Date),
            leaderMode: 'auto',
            leaderId: null,
            leaderSetBy: null,
            createdBy: { userId: 'user-ana', name: 'Ana' },
            agents: [
              {
                id: 'a-iara',
                name: 'Iara',
                rank: 'recruit',
                iconFace: 1,
                iconScheme: 'a',
                roleId: 'marketing.x',
                hiredAt: minutes(0),
                activeRuns: 0,
                hasRuns: false,
              },
              expect.objectContaining({ id: 'a-vera' }),
              expect.objectContaining({ id: 'a-kim' }),
            ],
          },
        ],
      },
      {
        id: expect.any(String),
        sector: 'technology',
        createdAt: expect.any(Date),
        squads: [
          expect.objectContaining({
            name: 'Core',
            agents: [expect.objectContaining({ id: 'a-rook' })],
          }),
        ],
      },
    ])
    expect(await teams.listTree('company-beta')).toEqual([])
  })
})

async function seedLaunches() {
  const { squadId } = await hire(
    'a-iara',
    'Iara',
    'marketing',
    { newName: 'Lançamentos' },
    minutes(0),
  )
  await hire('a-kim', 'Kim', 'marketing', { id: squadId }, minutes(1))
  const { squadId: other } = await hire(
    'a-vera',
    'Vera',
    'marketing',
    { newName: 'Conteúdo' },
    minutes(2),
  )
  return { launches: squadId, content: other }
}

const pin = (squadId: string, leaderId: string) =>
  teams.setLeader({
    squadId,
    mode: 'manual',
    leaderId,
    setByUserId: 'user-ana',
  })

describe('teams.createTeam', () => {
  it('creates the team of the sector', async () => {
    const created = await teams.createTeam({
      companyId: 'company-acme',
      sector: 'marketing',
    })

    expect(
      await prisma.team.findUnique({ where: { id: created.id } }),
    ).toMatchObject({ companyId: 'company-acme', sector: 'marketing' })
  })

  it('twice for the same sector throws TeamExistsError', async () => {
    await teams.createTeam({ companyId: 'company-acme', sector: 'marketing' })

    await expect(
      teams.createTeam({ companyId: 'company-acme', sector: 'marketing' }),
    ).rejects.toBeInstanceOf(TeamExistsError)
    await expect(
      teams.createTeam({ companyId: 'company-beta', sector: 'marketing' }),
    ).resolves.toEqual({ id: expect.any(String) })
  })

  it('rethrows other errors', async () => {
    await expect(
      teams.createTeam({ companyId: 'company-nope', sector: 'marketing' }),
    ).rejects.not.toBeInstanceOf(TeamExistsError)
  })
})

describe('teams.createSquad', () => {
  it('moves members and resets the pinned leader of the source squad', async () => {
    const { launches } = await seedLaunches()
    await pin(launches, 'a-kim')
    const team = (
      await prisma.squad.findUniqueOrThrow({
        where: { id: launches },
      })
    ).teamId

    const created = await teams.createSquad({
      companyId: 'company-acme',
      teamId: team,
      name: 'Novo',
      memberIds: ['a-kim'],
      createdByUserId: 'user-ana',
      monthlyLimitUsd: null,
    })

    expect(
      await prisma.squad.findUniqueOrThrow({ where: { id: created.id } }),
    ).toMatchObject({
      name: 'Novo',
      teamId: team,
      createdByUserId: 'user-ana',
      leaderMode: 'AUTO',
    })
    expect(
      (await prisma.agent.findUniqueOrThrow({ where: { id: 'a-kim' } }))
        .squadId,
    ).toBe(created.id)
    expect(
      await prisma.squad.findUniqueOrThrow({ where: { id: launches } }),
    ).toMatchObject({
      leaderMode: 'AUTO',
      leaderId: null,
      leaderSetByUserId: null,
    })
    expect(
      await prisma.spendingLimit.count({ where: { squadId: created.id } }),
    ).toBe(0)
  })

  it('keeps the pinned leader of the source squad when another member moves', async () => {
    const { launches } = await seedLaunches()
    await pin(launches, 'a-iara')
    const team = (
      await prisma.squad.findUniqueOrThrow({
        where: { id: launches },
      })
    ).teamId

    await teams.createSquad({
      companyId: 'company-acme',
      teamId: team,
      name: 'Novo',
      memberIds: ['a-kim'],
      createdByUserId: 'user-ana',
      monthlyLimitUsd: null,
    })

    expect(
      await prisma.squad.findUniqueOrThrow({ where: { id: launches } }),
    ).toMatchObject({ leaderMode: 'MANUAL', leaderId: 'a-iara' })
  })

  it('with limit creates the squad SpendingLimit', async () => {
    const { launches } = await seedLaunches()
    const team = (
      await prisma.squad.findUniqueOrThrow({
        where: { id: launches },
      })
    ).teamId

    const created = await teams.createSquad({
      companyId: 'company-acme',
      teamId: team,
      name: 'Novo',
      memberIds: [],
      createdByUserId: 'user-ana',
      monthlyLimitUsd: 12.5,
    })

    const limit = await prisma.spendingLimit.findFirstOrThrow({
      where: { squadId: created.id },
    })
    expect(limit.amountUsd.toNumber()).toBe(12.5)
    expect(limit).toMatchObject({
      companyId: 'company-acme',
      updatedByUserId: 'user-ana',
    })
  })

  it('with a taken name throws SquadNameTakenError and moves nobody', async () => {
    const { launches } = await seedLaunches()
    const team = (
      await prisma.squad.findUniqueOrThrow({
        where: { id: launches },
      })
    ).teamId

    await expect(
      teams.createSquad({
        companyId: 'company-acme',
        teamId: team,
        name: 'Conteúdo',
        memberIds: ['a-kim'],
        createdByUserId: 'user-ana',
        monthlyLimitUsd: 5,
      }),
    ).rejects.toBeInstanceOf(SquadNameTakenError)

    expect(
      (await prisma.agent.findUniqueOrThrow({ where: { id: 'a-kim' } }))
        .squadId,
    ).toBe(launches)
    expect(await prisma.squad.count()).toBe(2)
    expect(await prisma.spendingLimit.count()).toBe(0)
  })

  it('rethrows other errors', async () => {
    await expect(
      teams.createSquad({
        companyId: 'company-acme',
        teamId: 'team-nope',
        name: 'Novo',
        memberIds: [],
        createdByUserId: 'user-ana',
        monthlyLimitUsd: null,
      }),
    ).rejects.not.toBeInstanceOf(SquadNameTakenError)
  })
})

describe('teams.findSquad', () => {
  it('reads the squad and its leader pin', async () => {
    const { launches } = await seedLaunches()
    await pin(launches, 'a-kim')
    const row = await prisma.squad.findUniqueOrThrow({
      where: { id: launches },
    })

    expect(await teams.findSquad(launches)).toStrictEqual({
      id: launches,
      companyId: 'company-acme',
      teamId: row.teamId,
      name: 'Lançamentos',
      leaderMode: 'manual',
      leaderId: 'a-kim',
    })
    expect(await teams.findSquad('nada')).toBeNull()
  })
})

describe('teams.findCapri', () => {
  it('finds the Capri outside any squad, with run flags; none in other companies', async () => {
    await prisma.agent.create({
      data: {
        id: 'a-capri',
        companyId: 'company-acme',
        name: 'Capri',
        nameKey: 'capri',
        rank: 'LEGEND',
        roleId: 'board.director',
        hiredAt: minutes(0),
      },
    })

    expect(await teams.findCapri('company-acme')).toStrictEqual({
      id: 'a-capri',
      name: 'Capri',
      rank: 'legend',
      iconFace: null,
      iconScheme: null,
      roleId: 'board.director',
      hiredAt: minutes(0),
      activeRuns: 0,
      hasRuns: false,
    })
    expect(await teams.findCapri('company-beta')).toBeNull()
  })
})

describe('teams.setLeader', () => {
  it('manual then auto clears leaderId', async () => {
    const { launches } = await seedLaunches()

    await pin(launches, 'a-kim')
    expect(
      await prisma.squad.findUniqueOrThrow({ where: { id: launches } }),
    ).toMatchObject({
      leaderMode: 'MANUAL',
      leaderId: 'a-kim',
      leaderSetByUserId: 'user-ana',
    })

    await teams.setLeader({
      squadId: launches,
      mode: 'auto',
      leaderId: null,
      setByUserId: 'user-ana',
    })
    expect(
      await prisma.squad.findUniqueOrThrow({ where: { id: launches } }),
    ).toMatchObject({
      leaderMode: 'AUTO',
      leaderId: null,
      leaderSetByUserId: 'user-ana',
    })
  })
})

describe('teams.moveAgent', () => {
  it('returns fromSquadId and resets a pinned leader that left', async () => {
    const { launches, content } = await seedLaunches()
    await pin(launches, 'a-kim')

    expect(
      await teams.moveAgent({ agentId: 'a-kim', squadId: content }),
    ).toEqual({ fromSquadId: launches })

    expect(
      (await prisma.agent.findUniqueOrThrow({ where: { id: 'a-kim' } }))
        .squadId,
    ).toBe(content)
    expect(
      await prisma.squad.findUniqueOrThrow({ where: { id: launches } }),
    ).toMatchObject({
      leaderMode: 'AUTO',
      leaderId: null,
      leaderSetByUserId: null,
    })
  })

  it('keeps the pin when the agent is moved into the squad it is already in', async () => {
    const { launches } = await seedLaunches()
    await pin(launches, 'a-kim')

    expect(
      await teams.moveAgent({ agentId: 'a-kim', squadId: launches }),
    ).toEqual({ fromSquadId: launches })

    expect(
      await prisma.squad.findUniqueOrThrow({ where: { id: launches } }),
    ).toMatchObject({ leaderMode: 'MANUAL', leaderId: 'a-kim' })
  })

  it('keeps the pin when another agent leaves and reports a null origin', async () => {
    const { launches, content } = await seedLaunches()
    await pin(launches, 'a-iara')

    await teams.moveAgent({ agentId: 'a-kim', squadId: content })
    expect(
      await prisma.squad.findUniqueOrThrow({ where: { id: launches } }),
    ).toMatchObject({ leaderMode: 'MANUAL', leaderId: 'a-iara' })

    await prisma.agent.update({
      where: { id: 'a-kim' },
      data: { squadId: null },
    })
    expect(
      await teams.moveAgent({ agentId: 'a-kim', squadId: launches }),
    ).toEqual({ fromSquadId: null })
  })
})

describe('teams.listTree leader and run fields', () => {
  it('returns leader fields and activeRuns/hasRuns', async () => {
    const { launches } = await seedLaunches()
    await pin(launches, 'a-kim')
    await prisma.squad.update({
      where: { id: launches },
      data: { createdByUserId: 'user-ana' },
    })
    await prisma.project.create({
      data: { id: 'project-1', companyId: 'company-acme', name: 'Site' },
    })
    const chat = await prisma.chat.create({
      data: {
        companyId: 'company-acme',
        projectId: 'project-1',
        agentId: 'a-iara',
        userId: 'user-ana',
      },
    })
    const run = (status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED') => ({
      companyId: 'company-acme',
      projectId: 'project-1',
      agentId: 'a-iara',
      chatId: chat.id,
      status,
    })
    await prisma.run.createMany({
      data: [run('QUEUED'), run('RUNNING'), run('COMPLETED'), run('FAILED')],
    })

    const tree = await teams.listTree('company-acme')
    const squad = tree[0]!.squads.find((s) => s.id === launches)!

    expect(squad).toMatchObject({
      leaderMode: 'manual',
      leaderId: 'a-kim',
      leaderSetBy: { userId: 'user-ana', name: 'Ana' },
      createdBy: { userId: 'user-ana', name: 'Ana' },
    })
    expect(squad.agents.find((a) => a.id === 'a-iara')).toMatchObject({
      activeRuns: 2,
      hasRuns: true,
    })
    expect(squad.agents.find((a) => a.id === 'a-kim')).toMatchObject({
      activeRuns: 0,
      hasRuns: false,
    })
  })
})
