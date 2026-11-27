import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import {
  aCompany,
  aMembership,
  seedCompany,
  seedUser,
} from '../testing/fixtures.ts'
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

    expect(await companies.findById('company-acme')).toStrictEqual({
      ...aCompany(),
      timeZone: 'America/Sao_Paulo',
    })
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
      nameKey: 'capri',
      rank: 'LEGEND',
      rankLocked: true,
      roleId: 'board.director',
      sector: 'board',
      modelId: 'sonnet-5.5',
      workModelId: 'sonnet-5.5',
      squadId: null,
      iconFace: null,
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
          nameKey: 'outra capri',
          rank: 'LEGEND',
        },
      }),
    ).rejects.toThrow()
  })

  it('findProjectIds devolve só os projetos da empresa', async () => {
    await seedCompany(prisma)
    await seedCompany(prisma, { id: 'company-outra', name: 'Outra' })
    await prisma.project.createMany({
      data: [
        { id: 'p-1', companyId: 'company-acme', name: 'Site' },
        { id: 'p-2', companyId: 'company-acme', name: 'App' },
        { id: 'p-alheio', companyId: 'company-outra', name: 'Alheio' },
      ],
    })

    const found = await companies.findProjectIds('company-acme', [
      'p-2',
      'p-alheio',
      'p-nenhum',
      'p-1',
    ])

    expect([...found].sort()).toEqual(['p-1', 'p-2'])
    expect(await companies.findProjectIds('company-acme', [])).toEqual([])
  })
})
