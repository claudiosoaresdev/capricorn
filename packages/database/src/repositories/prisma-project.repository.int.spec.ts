import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { NOW, seedCompany } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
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
