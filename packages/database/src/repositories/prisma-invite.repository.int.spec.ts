import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import type { Invite } from '@capricorn/auth'

import { minutesFrom, NOW, seedCompany, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaInviteRepository } from './prisma-invite.repository.ts'

const prisma = createTestPrisma()
const invites = new PrismaInviteRepository(prisma)
const LATER = minutesFrom(NOW, 5)

function anInvite(overrides: Partial<Invite> = {}): Invite {
  return {
    id: 'inv-1',
    companyId: 'company-acme',
    email: 'bia@exemplo.com',
    role: 'member',
    projectIds: ['p-1', 'p-2'],
    tokenHash: 'hash-1',
    invitedById: 'user-ana',
    expiresAt: minutesFrom(NOW, 60),
    acceptedAt: null,
    revokedAt: null,
    ...overrides,
  }
}

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
  await seedCompany(prisma)
  await seedCompany(prisma, { id: 'company-outra', name: 'Outra' })
})
afterAll(() => prisma.$disconnect())

describe('PrismaInviteRepository', () => {
  it('grava e acha pelo id e pelo hash, mapeando o papel (member ↔ MEMBER, admin ↔ ADMIN)', async () => {
    await invites.create(anInvite())
    await invites.create(
      anInvite({
        id: 'inv-2',
        tokenHash: 'hash-2',
        role: 'admin',
        projectIds: [],
      }),
    )

    const rows = await prisma.invite.findMany({ orderBy: { id: 'asc' } })
    expect(rows.map((row) => row.role)).toEqual(['MEMBER', 'ADMIN'])
    expect(await invites.findById('inv-1')).toStrictEqual(anInvite())
    expect((await invites.findByHash('hash-2'))?.role).toBe('admin')
    expect(await invites.findById('nao-existe')).toBeNull()
    expect(await invites.findByHash('outro')).toBeNull()
  })

  it('grava o e-mail normalizado', async () => {
    await invites.create(anInvite({ email: ' Bia@Exemplo.COM ' }))

    expect((await invites.findById('inv-1'))?.email).toBe('bia@exemplo.com')
  })

  it('listPending devolve só os não aceitos, não revogados e não expirados da empresa', async () => {
    await invites.create(anInvite({ id: 'pendente', tokenHash: 'h1' }))
    await invites.create(
      anInvite({ id: 'aceito', tokenHash: 'h2', acceptedAt: NOW }),
    )
    await invites.create(
      anInvite({ id: 'revogado', tokenHash: 'h3', revokedAt: NOW }),
    )
    await invites.create(
      anInvite({ id: 'expira-agora', tokenHash: 'h4', expiresAt: NOW }),
    )
    await invites.create(
      anInvite({ id: 'outra', tokenHash: 'h5', companyId: 'company-outra' }),
    )

    const pending = await invites.listPending('company-acme', NOW)

    expect(pending).toStrictEqual([
      anInvite({ id: 'pendente', tokenHash: 'h1' }),
    ])
  })

  it('revoke grava revokedAt', async () => {
    await invites.create(anInvite())

    await invites.revoke('inv-1', NOW)

    expect((await invites.findById('inv-1'))?.revokedAt).toEqual(NOW)
  })

  it('markAccepted não aceita duas vezes nem aceita convite revogado', async () => {
    await invites.create(anInvite())
    await invites.create(
      anInvite({ id: 'revogado', tokenHash: 'h2', revokedAt: NOW }),
    )

    const results = await Promise.all([
      invites.markAccepted('inv-1', NOW),
      invites.markAccepted('inv-1', NOW),
    ])
    expect(results.sort()).toEqual([false, true])
    expect(await invites.markAccepted('inv-1', LATER)).toBe(false)
    expect(await invites.markAccepted('revogado', NOW)).toBe(false)

    expect((await invites.findById('inv-1'))?.acceptedAt).toEqual(NOW)
    expect((await invites.findById('revogado'))?.acceptedAt).toBeNull()
  })

  it('invalidatePending revoga os pendentes da empresa para o e-mail normalizado', async () => {
    await invites.create(anInvite({ id: 'pendente', tokenHash: 'h1' }))
    await invites.create(
      anInvite({ id: 'aceito', tokenHash: 'h2', acceptedAt: NOW }),
    )
    await invites.create(
      anInvite({
        id: 'outro-email',
        tokenHash: 'h3',
        email: 'caio@exemplo.com',
      }),
    )
    await invites.create(
      anInvite({ id: 'outra', tokenHash: 'h4', companyId: 'company-outra' }),
    )

    await invites.invalidatePending('company-acme', ' BIA@exemplo.com ', LATER)

    expect((await invites.findById('pendente'))?.revokedAt).toEqual(LATER)
    expect((await invites.findById('aceito'))?.revokedAt).toBeNull()
    expect((await invites.findById('outro-email'))?.revokedAt).toBeNull()
    expect((await invites.findById('outra'))?.revokedAt).toBeNull()
  })
})
