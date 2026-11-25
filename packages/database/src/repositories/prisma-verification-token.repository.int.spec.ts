import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import type { VerificationToken } from '@capricorn/auth'

import { minutesFrom, NOW, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaVerificationTokenRepository } from './prisma-verification-token.repository.ts'

const prisma = createTestPrisma()
const tokens = new PrismaVerificationTokenRepository(prisma)

function aToken(overrides: Partial<VerificationToken> = {}): VerificationToken {
  return {
    id: 'vt-1',
    userId: 'user-ana',
    purpose: 'email_verification',
    tokenHash: 'hash-1',
    expiresAt: minutesFrom(NOW, 60),
    usedAt: null,
    ...overrides,
  }
}

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
  await seedUser(prisma, { id: 'user-bia', email: 'bia@exemplo.com' })
})
afterAll(() => prisma.$disconnect())

describe('PrismaVerificationTokenRepository', () => {
  it('mapeia o propósito: email_verification ↔ EMAIL_VERIFICATION, password_reset ↔ PASSWORD_RESET', async () => {
    await tokens.create(aToken())
    await tokens.create(
      aToken({ id: 'vt-2', tokenHash: 'hash-2', purpose: 'password_reset' }),
    )

    const rows = await prisma.verificationToken.findMany({
      orderBy: { id: 'asc' },
    })
    expect(rows.map((row) => row.purpose)).toEqual([
      'EMAIL_VERIFICATION',
      'PASSWORD_RESET',
    ])
    expect(await tokens.findByHash('hash-1')).toStrictEqual(aToken())
    expect((await tokens.findByHash('hash-2'))?.purpose).toBe('password_reset')
    expect(await tokens.findByHash('outro')).toBeNull()
  })

  it('markUsed é atômico: duas chamadas simultâneas, exatamente um true', async () => {
    await tokens.create(aToken())

    const results = await Promise.all([
      tokens.markUsed('vt-1', NOW),
      tokens.markUsed('vt-1', NOW),
    ])

    expect(results.filter(Boolean)).toHaveLength(1)
    expect((await tokens.findByHash('hash-1'))?.usedAt).toEqual(NOW)
    expect(await tokens.markUsed('nao-existe', NOW)).toBe(false)
  })

  it('invalidateActive marca só os não usados da pessoa com o mesmo propósito', async () => {
    const earlier = minutesFrom(NOW, -10)
    await tokens.create(aToken({ id: 'ativo', tokenHash: 'h-ativo' }))
    await tokens.create(
      aToken({ id: 'usado', tokenHash: 'h-usado', usedAt: earlier }),
    )
    await tokens.create(
      aToken({ id: 'reset', tokenHash: 'h-reset', purpose: 'password_reset' }),
    )
    await tokens.create(
      aToken({ id: 'da-bia', tokenHash: 'h-bia', userId: 'user-bia' }),
    )

    await tokens.invalidateActive('user-ana', 'email_verification', NOW)

    expect((await tokens.findByHash('h-ativo'))?.usedAt).toEqual(NOW)
    expect((await tokens.findByHash('h-usado'))?.usedAt).toEqual(earlier)
    expect((await tokens.findByHash('h-reset'))?.usedAt).toBeNull()
    expect((await tokens.findByHash('h-bia'))?.usedAt).toBeNull()
  })
})
