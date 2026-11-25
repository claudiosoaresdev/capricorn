import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { aMembership, seedCompany, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaMembershipRepository } from './prisma-membership.repository.ts'

const prisma = createTestPrisma()
const memberships = new PrismaMembershipRepository(prisma)

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
  await seedUser(prisma, { id: 'user-bia', email: 'bia@exemplo.com' })
  await seedCompany(prisma)
  await seedCompany(prisma, { id: 'company-outra', name: 'Outra' })
  await prisma.project.createMany({
    data: [
      { id: 'p-1', companyId: 'company-acme', name: 'Site' },
      { id: 'p-2', companyId: 'company-acme', name: 'App' },
    ],
  })
})
afterAll(() => prisma.$disconnect())

describe('PrismaMembershipRepository', () => {
  it('membership devolve projectIds', async () => {
    const membership = aMembership({
      role: 'member',
      projectIds: ['p-2', 'p-1'],
    })
    await memberships.create(membership)

    expect(await memberships.findById(membership.id)).toStrictEqual({
      ...membership,
      projectIds: ['p-1', 'p-2'],
    })
    expect(await memberships.findById('nao-existe')).toBeNull()
  })

  it('mapeia enums Prisma ↔ domínio: owner ↔ OWNER, admin ↔ ADMIN, member ↔ MEMBER', async () => {
    await memberships.create(aMembership({ id: 'm-owner', role: 'owner' }))
    await memberships.create(
      aMembership({ id: 'm-admin', userId: 'user-bia', role: 'admin' }),
    )
    await memberships.create(
      aMembership({
        id: 'm-member',
        companyId: 'company-outra',
        role: 'member',
      }),
    )

    const rows = await prisma.membership.findMany({ orderBy: { id: 'asc' } })
    expect(rows.map((row) => [row.id, row.role])).toEqual([
      ['m-admin', 'ADMIN'],
      ['m-member', 'MEMBER'],
      ['m-owner', 'OWNER'],
    ])
    expect((await memberships.findById('m-owner'))?.role).toBe('owner')
    expect((await memberships.findById('m-admin'))?.role).toBe('admin')
    expect((await memberships.findById('m-member'))?.role).toBe('member')
  })

  it('findByUserAndCompany acha o vínculo da pessoa na empresa', async () => {
    await memberships.create(aMembership())

    expect(
      (await memberships.findByUserAndCompany('user-ana', 'company-acme'))?.id,
    ).toBe('membership-ana')
    expect(
      await memberships.findByUserAndCompany('user-ana', 'company-outra'),
    ).toBeNull()
  })

  it('findByEmailAndCompany acha o vínculo pelo e-mail normalizado', async () => {
    await memberships.create(aMembership())

    expect(
      (
        await memberships.findByEmailAndCompany(
          ' ANA@Exemplo.com ',
          'company-acme',
        )
      )?.id,
    ).toBe('membership-ana')
    expect(
      await memberships.findByEmailAndCompany(
        'ana@exemplo.com',
        'company-outra',
      ),
    ).toBeNull()
    expect(
      await memberships.findByEmailAndCompany(
        'caio@exemplo.com',
        'company-acme',
      ),
    ).toBeNull()
  })

  it('listForUser e listByCompany', async () => {
    await memberships.create(aMembership({ id: 'm-1' }))
    await memberships.create(
      aMembership({ id: 'm-2', companyId: 'company-outra' }),
    )
    await memberships.create(
      aMembership({ id: 'm-3', userId: 'user-bia', role: 'member' }),
    )

    const ofAna = await memberships.listForUser('user-ana')
    const ofAcme = await memberships.listByCompany('company-acme')

    expect(ofAna.map((m) => m.id).sort()).toEqual(['m-1', 'm-2'])
    expect(ofAcme.map((m) => m.id).sort()).toEqual(['m-1', 'm-3'])
  })

  it('updateRole troca o papel; remove apaga o vínculo e os projetos dele', async () => {
    await memberships.create(aMembership({ projectIds: ['p-1'] }))
    await memberships.create(
      aMembership({ id: 'm-bia', userId: 'user-bia', role: 'member' }),
    )

    await memberships.updateRole('m-bia', 'admin')
    await memberships.remove('membership-ana')
    await memberships.updateRole('nao-existe', 'admin')
    await memberships.remove('nao-existe')

    expect((await memberships.findById('m-bia'))?.role).toBe('admin')
    expect(await memberships.findById('membership-ana')).toBeNull()
    expect(await prisma.projectMember.count()).toBe(0)
  })

  it('countOwners conta só os donos da empresa', async () => {
    await memberships.create(aMembership())
    await memberships.create(
      aMembership({ id: 'm-bia', userId: 'user-bia', role: 'admin' }),
    )
    await memberships.create(
      aMembership({ id: 'm-outra', companyId: 'company-outra' }),
    )

    expect(await memberships.countOwners('company-acme')).toBe(1)

    await memberships.updateRole('m-bia', 'owner')

    expect(await memberships.countOwners('company-acme')).toBe(2)
  })
})
