import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { minutesFrom, NOW, seedAgentWorld } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { createPrismaSpendingRepositories } from './prisma-spending.repository.ts'

const prisma = createTestPrisma()
const { spending } = createPrismaSpendingRepositories(prisma)

let world: Awaited<ReturnType<typeof seedAgentWorld>>
let chatId: string

const FROM = new Date('2026-11-01T00:00:00.000Z')
const TO = new Date('2026-12-01T00:00:00.000Z')

async function aRun(
  id: string,
  costUsd: number,
  createdAt: Date,
  overrides: { agentId?: string; squadId?: string | null } = {},
) {
  await prisma.run.create({
    data: {
      id,
      companyId: world.companyId,
      projectId: world.projectId,
      agentId: overrides.agentId ?? world.agentId,
      chatId,
      squadId: overrides.squadId ?? null,
      costUsd,
      createdAt,
    },
  })
}

beforeEach(async () => {
  await truncateAll(prisma)
  world = await seedAgentWorld(prisma)
  chatId = (
    await prisma.chat.create({
      data: {
        companyId: world.companyId,
        projectId: world.projectId,
        agentId: world.agentId,
        userId: world.userId,
      },
    })
  ).id
  await prisma.team.create({
    data: { id: 'team-1', companyId: world.companyId, sector: 'engineering' },
  })
  for (const id of ['squad-a', 'squad-b']) {
    await prisma.squad.create({
      data: { id, companyId: world.companyId, teamId: 'team-1', name: id },
    })
  }
})
afterAll(() => prisma.$disconnect())

const limit = (squadId: string | null, amountUsd: number | null) => ({
  companyId: world.companyId,
  squadId,
  amountUsd,
  userId: world.userId,
  now: NOW,
})

describe('limites', () => {
  it('um limite de empresa só, apesar do squadId nulo', async () => {
    expect(await spending.setLimit(limit(null, 100))).toStrictEqual({
      previousUsd: null,
    })
    expect(await spending.setLimit(limit(null, 200))).toStrictEqual({
      previousUsd: 100,
    })

    expect(await spending.listLimits(world.companyId)).toStrictEqual([
      { squadId: null, amountUsd: 200 },
    ])
  })

  it('o índice parcial barra um segundo limite de empresa gravado por fora', async () => {
    await spending.setLimit(limit(null, 100))

    await expect(
      prisma.spendingLimit.create({
        data: {
          companyId: world.companyId,
          amountUsd: 1,
          updatedAt: NOW,
          updatedByUserId: world.userId,
        },
      }),
    ).rejects.toThrow()
  })

  it('limites por squad, atualização, remoção e apagar o squad leva o limite junto', async () => {
    await spending.setLimit(limit(null, 500))
    await spending.setLimit(limit('squad-a', 50.5))
    await spending.setLimit(limit('squad-b', 20))
    await spending.setLimit(limit('squad-a', 60))

    const listed = await spending.listLimits(world.companyId)
    expect(listed).toHaveLength(3)
    expect(listed).toEqual(
      expect.arrayContaining([
        { squadId: null, amountUsd: 500 },
        { squadId: 'squad-a', amountUsd: 60 },
        { squadId: 'squad-b', amountUsd: 20 },
      ]),
    )

    expect(await spending.setLimit(limit('squad-b', null))).toStrictEqual({
      previousUsd: 20,
    })
    expect(await spending.setLimit(limit('squad-b', null))).toStrictEqual({
      previousUsd: null,
    })
    await prisma.squad.delete({ where: { id: 'squad-a' } })
    expect(await spending.listLimits(world.companyId)).toStrictEqual([
      { squadId: null, amountUsd: 500 },
    ])
  })
})

describe('gastos', () => {
  it('soma por empresa e por squad dentro da janela [from, to)', async () => {
    await aRun('r1', 1.5, FROM, { squadId: 'squad-a' }) // em from: entra
    await aRun('r2', 2.25, minutesFrom(TO, -1), { squadId: 'squad-a' })
    await aRun('r3', 4, minutesFrom(NOW, 0), { squadId: 'squad-b' })
    await aRun('r4', 8, NOW) // sem squad: só na empresa
    await aRun('r5', 100, TO, { squadId: 'squad-a' }) // em to: fora
    await aRun('r6', 100, minutesFrom(FROM, -1), { squadId: 'squad-a' }) // antes: fora

    expect(await spending.sumByCompany(world.companyId, FROM, TO)).toBe(15.75)
    expect(await spending.sumBySquad(world.companyId, FROM, TO)).toStrictEqual(
      new Map([
        ['squad-a', 3.75],
        ['squad-b', 4],
      ]),
    )
  })

  it('sem execuções na janela, tudo zero', async () => {
    expect(await spending.sumByCompany(world.companyId, FROM, TO)).toBe(0)
    expect((await spending.sumBySquad(world.companyId, FROM, TO)).size).toBe(0)
    expect(
      await spending.topAgents(world.companyId, FROM, TO, 3),
    ).toStrictEqual([])
  })

  it('topAgents ordena pelo gasto, corta no limite e traz o rosto', async () => {
    await prisma.agent.create({
      data: {
        id: 'agent-2',
        companyId: world.companyId,
        name: 'Bia',
        nameKey: 'bia',
        iconFace: 4,
        iconScheme: 'a',
      },
    })
    await prisma.agent.create({
      data: {
        id: 'agent-3',
        companyId: world.companyId,
        name: 'Cau',
        nameKey: 'cau',
      },
    })
    await aRun('r1', 1, NOW)
    await aRun('r2', 2, NOW, { agentId: 'agent-2' })
    await aRun('r3', 0.5, NOW, { agentId: 'agent-2' })
    await aRun('r4', 9, TO, { agentId: 'agent-3' }) // fora da janela
    await aRun('r5', 0.1, NOW, { agentId: 'agent-3' })

    expect(
      await spending.topAgents(world.companyId, FROM, TO, 2),
    ).toStrictEqual([
      {
        agentId: 'agent-2',
        name: 'Bia',
        iconFace: 4,
        iconScheme: 'a',
        spentUsd: 2.5,
      },
      {
        agentId: world.agentId,
        name: 'Zé',
        iconFace: null,
        iconScheme: null,
        spentUsd: 1,
      },
    ])
  })
})
