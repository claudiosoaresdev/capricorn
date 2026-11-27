import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { NOW, seedCompany, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { createPrismaAgentRepository } from './prisma-agent.repository.ts'
import { createPrismaTeamRepository } from './prisma-team.repository.ts'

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
            agents: [
              {
                id: 'a-iara',
                name: 'Iara',
                rank: 'recruit',
                iconFace: 1,
                iconScheme: 'a',
                roleId: 'marketing.x',
                hiredAt: minutes(0),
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
