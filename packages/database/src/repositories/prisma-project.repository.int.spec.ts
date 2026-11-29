import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { NOW, seedCompany } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaMembershipRepository } from './prisma-membership.repository.ts'
import { createPrismaProjectRepositories } from './prisma-project.repository.ts'

const prisma = createTestPrisma()
const { projects } = createPrismaProjectRepositories(prisma)

beforeEach(async () => {
  await truncateAll(prisma)
  await seedCompany(prisma)
  await seedCompany(prisma, { id: 'company-beta', name: 'Beta' })
})
afterAll(() => prisma.$disconnect())

describe('projects', () => {
  it('create stores the project of the company', async () => {
    const created = await projects.create({
      id: 'project-1',
      companyId: 'company-acme',
      name: 'Site',
      createdAt: NOW,
    })

    expect(created).toStrictEqual({
      id: 'project-1',
      companyId: 'company-acme',
      name: 'Site',
      createdAt: NOW,
    })
  })

  it('findManyByIds returns only the existing ones, with their company', async () => {
    await projects.create({ id: 'p-a', companyId: 'company-acme', name: 'A' })
    await projects.create({ id: 'p-b', companyId: 'company-beta', name: 'B' })

    const found = await projects.findManyByIds(['p-b', 'p-a', 'nada'])

    expect(
      found
        .map(({ id, companyId }) => ({ id, companyId }))
        .sort((x, y) => x.id.localeCompare(y.id)),
    ).toStrictEqual([
      { id: 'p-a', companyId: 'company-acme' },
      { id: 'p-b', companyId: 'company-beta' },
    ])
    expect(await projects.findManyByIds([])).toStrictEqual([])
  })
})

const RESTRICTIONS = (
  ['RECRUIT', 'OPERATOR', 'SPECIALIST', 'ELITE', 'LEGEND'] as const
).map((rank) => ({
  rank,
  allowedActions: rank === 'OPERATOR' ? (['READ', 'EDIT'] as const) : [],
  deniedActions: rank === 'OPERATOR' ? (['PUSH'] as const) : [],
  approvalActions: rank === 'OPERATOR' ? (['RUN_COMMAND'] as const) : [],
}))

async function seedRunner(id = 'runner-1', lastSeenAt = NOW) {
  await prisma.user.create({
    data: {
      id: 'user-ana',
      email: 'ana@exemplo.com',
      name: 'Ana',
      passwordHash: 'h',
    },
  })
  await prisma.session.create({
    data: {
      id: `session-${id}`,
      userId: 'user-ana',
      deviceName: 'Mac',
      deviceKind: 'DESKTOP',
      lastUsedAt: NOW,
      absoluteExpiresAt: NOW,
    },
  })
  await prisma.membership.create({
    data: {
      id: 'membership-ana',
      userId: 'user-ana',
      companyId: 'company-acme',
      role: 'OWNER',
    },
  })
  await prisma.runner.create({
    data: {
      id,
      companyId: 'company-acme',
      userId: 'user-ana',
      sessionId: `session-${id}`,
      name: 'Mac',
      lastSeenAt,
    },
  })
}

describe('projects (open)', () => {
  it('create also links the membership when it is given', async () => {
    await seedRunner()

    await projects.create({
      id: 'p-m',
      companyId: 'company-acme',
      name: 'Com dono',
      membershipId: 'membership-ana',
    })

    expect(
      await prisma.projectMember.count({
        where: { projectId: 'p-m', membershipId: 'membership-ana' },
      }),
    ).toBe(1)
  })

  it('the project created with the membership shows up in the projectIds read by /me', async () => {
    await seedRunner()
    const memberships = new PrismaMembershipRepository(prisma)

    await projects.create({
      id: 'p-cli',
      companyId: 'company-acme',
      name: 'Pelo CLI',
      membershipId: 'membership-ana',
    })

    const [membership] = await memberships.listForUser('user-ana')
    expect(membership?.projectIds).toStrictEqual(['p-cli'])
  })

  it('createOpened stores project, member, runner link and the 5 restrictions', async () => {
    await seedRunner()

    const created = await projects.createOpened({
      id: 'p-open',
      companyId: 'company-acme',
      name: 'Site',
      createdAt: NOW,
      membershipId: 'membership-ana',
      runnerId: 'runner-1',
      path: '/Users/ana/site',
      restrictions: RESTRICTIONS.map((r) => ({
        ...r,
        allowedActions: [...r.allowedActions],
        deniedActions: [...r.deniedActions],
        approvalActions: [...r.approvalActions],
      })),
    })

    expect(created).toStrictEqual({ id: 'p-open', name: 'Site' })
    expect(
      await prisma.projectMember.count({ where: { projectId: 'p-open' } }),
    ).toBe(1)
    expect(
      await prisma.projectRunner.findUnique({ where: { projectId: 'p-open' } }),
    ).toStrictEqual({
      projectId: 'p-open',
      runnerId: 'runner-1',
      path: '/Users/ana/site',
    })
    const rows = await prisma.projectRankRestriction.findMany({
      where: { projectId: 'p-open' },
    })
    expect(rows).toHaveLength(5)
    expect(rows.find((r) => r.rank === 'OPERATOR')).toStrictEqual({
      projectId: 'p-open',
      rank: 'OPERATOR',
      allowedActions: ['READ', 'EDIT'],
      deniedActions: ['PUSH'],
      approvalActions: ['RUN_COMMAND'],
    })
  })

  it('createOpened leaves nothing behind when a step fails', async () => {
    await seedRunner()

    await expect(
      projects.createOpened({
        id: 'p-bad',
        companyId: 'company-acme',
        name: 'Ruim',
        createdAt: NOW,
        membershipId: 'membership-ana',
        runnerId: 'runner-inexistente',
        path: '/x',
        restrictions: [],
      }),
    ).rejects.toThrow()

    expect(await prisma.project.count({ where: { id: 'p-bad' } })).toBe(0)
  })

  it('listForCompany lists by name with runner, running runs and pending approvals', async () => {
    await seedRunner('runner-1', NOW)
    await projects.create({
      id: 'p-b',
      companyId: 'company-acme',
      name: 'Beta',
    })
    await projects.create({
      id: 'p-a',
      companyId: 'company-acme',
      name: 'Alfa',
    })
    await projects.create({
      id: 'p-o',
      companyId: 'company-beta',
      name: 'Outra',
    })
    await prisma.projectRunner.create({
      data: { projectId: 'p-a', runnerId: 'runner-1', path: '/a' },
    })
    await prisma.agent.create({
      data: { id: 'ag', companyId: 'company-acme', name: 'Zé', nameKey: 'zé' },
    })
    const chat = await prisma.chat.create({
      data: {
        companyId: 'company-acme',
        projectId: 'p-a',
        agentId: 'ag',
        userId: 'user-ana',
      },
    })
    for (const status of [
      'RUNNING',
      'RUNNING',
      'QUEUED',
      'COMPLETED',
    ] as const) {
      await prisma.run.create({
        data: {
          companyId: 'company-acme',
          projectId: 'p-a',
          agentId: 'ag',
          chatId: chat.id,
          status,
        },
      })
    }
    for (const status of ['PENDING', 'APPROVED'] as const) {
      await prisma.approvalRequest.create({
        data: {
          companyId: 'company-acme',
          projectId: 'p-a',
          type: 'HIRE',
          status,
          requestedByAgentId: 'ag',
          payload: {},
          expiresAt: NOW,
        },
      })
    }

    const all = await projects.listForCompany('company-acme', 'all')

    expect(all).toStrictEqual([
      {
        id: 'p-a',
        name: 'Alfa',
        path: '/a',
        runnerId: 'runner-1',
        runnerLastSeenAt: NOW,
        runningRuns: 3,
        pendingApprovals: 1,
      },
      {
        id: 'p-b',
        name: 'Beta',
        path: null,
        runnerId: null,
        runnerLastSeenAt: null,
        runningRuns: 0,
        pendingApprovals: 0,
      },
    ])
  })

  it('listForCompany with ids returns only the listed projects of the company', async () => {
    await projects.create({
      id: 'p-b',
      companyId: 'company-acme',
      name: 'Beta',
    })
    await projects.create({
      id: 'p-a',
      companyId: 'company-acme',
      name: 'Alfa',
    })
    await projects.create({
      id: 'p-o',
      companyId: 'company-beta',
      name: 'Outra',
    })

    const some = await projects.listForCompany('company-acme', ['p-b', 'p-o'])

    expect(some.map((p) => p.id)).toStrictEqual(['p-b'])
    expect(await projects.listForCompany('company-acme', [])).toStrictEqual([])
  })
})

describe('projects.findRankPolicies', () => {
  it('devolve as 5 linhas do projeto aberto, e nada para quem não existe', async () => {
    await seedRunner()
    await projects.createOpened({
      id: 'p-open',
      companyId: 'company-acme',
      name: 'Aberto',
      createdAt: NOW,
      membershipId: 'membership-ana',
      runnerId: 'runner-1',
      path: '/tmp/x',
      restrictions: RESTRICTIONS.map((r) => ({
        ...r,
        allowedActions: [...r.allowedActions],
        deniedActions: [...r.deniedActions],
        approvalActions: [...r.approvalActions],
      })),
    })

    const policies = await projects.findRankPolicies('p-open')

    expect(policies).toHaveLength(5)
    expect(policies.find((p) => p.rank === 'OPERATOR')).toStrictEqual({
      rank: 'OPERATOR',
      allowedActions: ['READ', 'EDIT'],
      deniedActions: ['PUSH'],
      approvalActions: ['RUN_COMMAND'],
    })
    expect(await projects.findRankPolicies('nada')).toStrictEqual([])
  })
})

describe('projects.setRankCell', () => {
  async function seedOpened() {
    await seedRunner()
    await projects.createOpened({
      id: 'p-open',
      companyId: 'company-acme',
      name: 'Aberto',
      createdAt: NOW,
      membershipId: 'membership-ana',
      runnerId: 'runner-1',
      path: '/tmp/x',
      restrictions: RESTRICTIONS.map((r) => ({
        ...r,
        allowedActions: [...r.allowedActions],
        deniedActions: [...r.deniedActions],
        approvalActions: [...r.approvalActions],
      })),
    })
  }
  const operator = async () =>
    prisma.projectRankRestriction.findUniqueOrThrow({
      where: { projectId_rank: { projectId: 'p-open', rank: 'OPERATOR' } },
    })

  it('setRankCell moves the action between lists', async () => {
    await seedOpened()

    const result = await projects.setRankCell({
      projectId: 'p-open',
      rank: 'OPERATOR',
      action: 'PUSH',
      level: 'allow',
    })

    expect(result).toStrictEqual({ previous: 'deny' })
    const row = await operator()
    expect(row.deniedActions).toStrictEqual([])
    expect(row.allowedActions).toStrictEqual(['READ', 'EDIT', 'PUSH'])
    expect(row.approvalActions).toStrictEqual(['RUN_COMMAND'])
  })

  it('setRankCell reports the level the action was in before', async () => {
    await seedOpened()

    expect(
      await projects.setRankCell({
        projectId: 'p-open',
        rank: 'OPERATOR',
        action: 'RUN_COMMAND',
        level: 'deny',
      }),
    ).toStrictEqual({ previous: 'ask' })
    expect(
      await projects.setRankCell({
        projectId: 'p-open',
        rank: 'OPERATOR',
        action: 'READ',
        level: 'ask',
      }),
    ).toStrictEqual({ previous: 'allow' })
    const row = await operator()
    expect(row.deniedActions).toStrictEqual(['PUSH', 'RUN_COMMAND'])
    expect(row.approvalActions).toStrictEqual(['READ'])
  })

  it('setRankCell creates the row when the rank has none', async () => {
    await seedRunner()
    await projects.create({
      id: 'p-bare',
      companyId: 'company-acme',
      name: 'Sem linhas',
    })

    const result = await projects.setRankCell({
      projectId: 'p-bare',
      rank: 'ELITE',
      action: 'EDIT',
      level: 'ask',
    })

    expect(result).toStrictEqual({ previous: null })
    expect(
      await prisma.projectRankRestriction.findUniqueOrThrow({
        where: { projectId_rank: { projectId: 'p-bare', rank: 'ELITE' } },
      }),
    ).toStrictEqual({
      projectId: 'p-bare',
      rank: 'ELITE',
      allowedActions: [],
      deniedActions: [],
      approvalActions: ['EDIT'],
    })
  })

  it('setRankCell reports null when the action was in no list', async () => {
    await seedOpened()

    const result = await projects.setRankCell({
      projectId: 'p-open',
      rank: 'RECRUIT',
      action: 'READ',
      level: 'allow',
    })

    expect(result).toStrictEqual({ previous: null })
    expect(
      (await projects.findRankPolicies('p-open')).find(
        (p) => p.rank === 'RECRUIT',
      )?.allowedActions,
    ).toStrictEqual(['READ'])
  })
})
