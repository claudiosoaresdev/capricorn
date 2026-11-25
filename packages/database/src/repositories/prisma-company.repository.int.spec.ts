import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { aCompany, aMembership, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaCompanyRepository } from './prisma-company.repository.ts'

const prisma = createTestPrisma()
const companies = new PrismaCompanyRepository(prisma)

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
})
afterAll(() => prisma.$disconnect())

describe('PrismaCompanyRepository', () => {
  it('cria empresa, vínculo de dono e a Capri como LEGEND', async () => {
    await companies.createWithOwnerAndCapri({
      company: aCompany(),
      ownerMembership: aMembership(),
      capriAgentId: 'agent-capri',
    })

    expect(await companies.findById('company-acme')).toStrictEqual(aCompany())
    expect(await companies.findById('nao-existe')).toBeNull()
    const membership = await prisma.membership.findUniqueOrThrow({
      where: { id: 'membership-ana' },
    })
    expect(membership).toMatchObject({
      companyId: 'company-acme',
      role: 'OWNER',
    })
    const capri = await prisma.agent.findUniqueOrThrow({
      where: { id: 'agent-capri' },
    })
    expect(capri).toMatchObject({
      companyId: 'company-acme',
      name: 'Capri',
      rank: 'LEGEND',
    })
  })

  it('createWithOwnerAndCapri é transacional: se a Capri falha, não sobra empresa nem vínculo', async () => {
    await companies.createWithOwnerAndCapri({
      company: aCompany(),
      ownerMembership: aMembership(),
      capriAgentId: 'agent-capri',
    })

    await expect(
      companies.createWithOwnerAndCapri({
        company: aCompany({ id: 'company-orfa', name: 'Órfã' }),
        ownerMembership: aMembership({
          id: 'membership-orfa',
          companyId: 'company-orfa',
        }),
        capriAgentId: 'agent-capri',
      }),
    ).rejects.toThrow()

    expect(await companies.findById('company-orfa')).toBeNull()
    expect(
      await prisma.membership.findUnique({ where: { id: 'membership-orfa' } }),
    ).toBeNull()
  })

  it('o banco recusa uma segunda LEGEND na mesma empresa', async () => {
    await companies.createWithOwnerAndCapri({
      company: aCompany(),
      ownerMembership: aMembership(),
      capriAgentId: 'agent-capri',
    })

    await expect(
      prisma.agent.create({
        data: {
          id: 'agent-2',
          companyId: 'company-acme',
          name: 'Outra Capri',
          rank: 'LEGEND',
        },
      }),
    ).rejects.toThrow()
  })
})
