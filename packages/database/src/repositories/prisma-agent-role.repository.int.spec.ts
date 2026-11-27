import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { NOW, seedCompany, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import {
  type AgentRoleRecord,
  createPrismaAgentRoleRepository,
} from './prisma-agent-role.repository.ts'

const prisma = createTestPrisma()
const { agentRoles } = createPrismaAgentRoleRepository(prisma)

const aRole = (overrides: Partial<AgentRoleRecord> = {}): AgentRoleRecord => ({
  id: 'role-barista',
  companyId: 'company-acme',
  sector: 'product',
  title: 'Barista digital',
  summary: 'Cuida do cardápio do app.',
  responsibilities: ['Atualiza o cardápio'],
  tools: ['Read', 'Grep'],
  starterSkills: [],
  canLeadSquad: false,
  createdByUserId: 'user-ana',
  createdAt: NOW,
  ...overrides,
})

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
  await seedCompany(prisma)
  await seedCompany(prisma, { id: 'company-beta', name: 'Beta' })
})
afterAll(() => prisma.$disconnect())

describe('agentRoles', () => {
  it('create stores and returns the role; findById reads it back', async () => {
    expect(await agentRoles.create(aRole())).toStrictEqual(aRole())
    expect(await agentRoles.findById('role-barista')).toStrictEqual(aRole())
    expect(await agentRoles.findById('nada')).toBeNull()
  })

  it('listByCompany returns only that company, oldest first', async () => {
    await agentRoles.create(
      aRole({ id: 'role-2', createdAt: new Date(NOW.getTime() + 1000) }),
    )
    await agentRoles.create(aRole())
    await agentRoles.create(
      aRole({ id: 'role-beta', companyId: 'company-beta' }),
    )

    expect(
      (await agentRoles.listByCompany('company-acme')).map(({ id }) => id),
    ).toEqual(['role-barista', 'role-2'])
  })
})
