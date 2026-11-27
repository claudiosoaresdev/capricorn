import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { seedCompany } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { createPrismaAgentRepository } from './prisma-agent.repository.ts'

const prisma = createTestPrisma()
const { agents } = createPrismaAgentRepository(prisma)

beforeEach(async () => {
  await truncateAll(prisma)
  await seedCompany(prisma)
  await seedCompany(prisma, { id: 'company-beta', name: 'Beta' })
  await prisma.agent.createMany({
    data: [
      { id: 'agent-ze', companyId: 'company-acme', name: 'Zé' },
      { id: 'agent-iara', companyId: 'company-acme', name: 'Iara' },
      { id: 'agent-beto', companyId: 'company-beta', name: 'Beto' },
    ],
  })
})
afterAll(() => prisma.$disconnect())

describe('agents', () => {
  it('findById returns the agent with its company, or null', async () => {
    expect(await agents.findById('agent-iara')).toStrictEqual({
      id: 'agent-iara',
      companyId: 'company-acme',
      name: 'Iara',
    })
    expect(await agents.findById('nada')).toBeNull()
  })

  it('countByCompany counts only the agents of that company', async () => {
    expect(await agents.countByCompany('company-acme')).toBe(2)
    expect(await agents.countByCompany('company-beta')).toBe(1)
    expect(await agents.countByCompany('outra')).toBe(0)
  })
})
