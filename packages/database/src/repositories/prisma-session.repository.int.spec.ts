import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { aSession, minutesFrom, NOW, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaSessionRepository } from './prisma-session.repository.ts'

const prisma = createTestPrisma()
const sessions = new PrismaSessionRepository(prisma)
const LATER = minutesFrom(NOW, 5)

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
  await seedUser(prisma, { id: 'user-bia', email: 'bia@exemplo.com' })
})
afterAll(() => prisma.$disconnect())

describe('PrismaSessionRepository', () => {
  it('mapeia enums Prisma ↔ domínio: desktop ↔ DESKTOP, mobile ↔ MOBILE', async () => {
    await sessions.create(aSession({ id: 's-desktop', deviceKind: 'desktop' }))
    await sessions.create(aSession({ id: 's-mobile', deviceKind: 'mobile' }))

    const rows = await prisma.session.findMany({ orderBy: { id: 'asc' } })
    expect(rows.map((row) => row.deviceKind)).toEqual(['DESKTOP', 'MOBILE'])
    expect((await sessions.findById('s-desktop'))?.deviceKind).toBe('desktop')
    expect((await sessions.findById('s-mobile'))?.deviceKind).toBe('mobile')
  })

  it('grava e lê a sessão como objeto de domínio', async () => {
    const session = aSession()
    await sessions.create(session)

    expect(await sessions.findById(session.id)).toStrictEqual(session)
    expect(await sessions.findById('nao-existe')).toBeNull()
  })

  it('touch atualiza lastUsedAt; rename troca deviceName', async () => {
    await sessions.create(aSession())

    await sessions.touch('session-1', LATER)
    await sessions.rename('session-1', 'Notebook da Ana')
    await sessions.touch('nao-existe', LATER)
    await sessions.rename('nao-existe', 'x')

    expect(await sessions.findById('session-1')).toStrictEqual(
      aSession({ lastUsedAt: LATER, deviceName: 'Notebook da Ana' }),
    )
  })

  it('revoke grava motivo e instante uma vez só', async () => {
    await sessions.create(aSession())

    await sessions.revoke('session-1', 'logout', NOW)
    await sessions.revoke('session-1', 'device_removed', LATER)

    const session = await sessions.findById('session-1')
    expect(session?.revokedAt).toEqual(NOW)
    expect(session?.revokedReason).toBe('logout')
  })

  it('revokeAllForUser respeita exceptSessionId e não mexe em outras pessoas', async () => {
    await sessions.create(aSession({ id: 'atual' }))
    await sessions.create(aSession({ id: 'outra' }))
    await sessions.create(
      aSession({ id: 'ja-revogada', revokedAt: NOW, revokedReason: 'logout' }),
    )
    await sessions.create(aSession({ id: 'da-bia', userId: 'user-bia' }))

    await sessions.revokeAllForUser(
      'user-ana',
      'others_removed',
      LATER,
      'atual',
    )

    expect((await sessions.findById('atual'))?.revokedAt).toBeNull()
    expect(await sessions.findById('outra')).toMatchObject({
      revokedAt: LATER,
      revokedReason: 'others_removed',
    })
    expect(await sessions.findById('ja-revogada')).toMatchObject({
      revokedAt: NOW,
      revokedReason: 'logout',
    })
    expect((await sessions.findById('da-bia'))?.revokedAt).toBeNull()
  })

  it('revokeAllForUser sem exceção revoga todas as sessões da pessoa', async () => {
    await sessions.create(aSession({ id: 'a' }))
    await sessions.create(aSession({ id: 'b' }))

    await sessions.revokeAllForUser('user-ana', 'password_reset', LATER)

    expect(await sessions.listActiveForUser('user-ana', NOW)).toEqual([])
  })

  it('listActiveForUser devolve só as não revogadas e não expiradas da pessoa', async () => {
    await sessions.create(aSession({ id: 'ativa', absoluteExpiresAt: LATER }))
    await sessions.create(
      aSession({ id: 'expira-agora', absoluteExpiresAt: NOW }),
    )
    await sessions.create(
      aSession({ id: 'revogada', revokedAt: NOW, revokedReason: 'logout' }),
    )
    await sessions.create(aSession({ id: 'da-bia', userId: 'user-bia' }))

    const active = await sessions.listActiveForUser('user-ana', NOW)

    expect(active).toStrictEqual([
      aSession({ id: 'ativa', absoluteExpiresAt: LATER }),
    ])
  })
})
