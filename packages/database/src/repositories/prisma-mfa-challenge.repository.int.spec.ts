import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import type { MfaChallenge } from '@capricorn/auth'

import { minutesFrom, NOW, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaMfaChallengeRepository } from './prisma-mfa-challenge.repository.ts'

const prisma = createTestPrisma()
const challenges = new PrismaMfaChallengeRepository(prisma)

function aChallenge(overrides: Partial<MfaChallenge> = {}): MfaChallenge {
  return {
    id: 'mfa-1',
    userId: 'user-ana',
    tokenHash: 'hash-1',
    method: 'password',
    expiresAt: minutesFrom(NOW, 5),
    attempts: 0,
    usedAt: null,
    ...overrides,
  }
}

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
})
afterAll(() => prisma.$disconnect())

describe('PrismaMfaChallengeRepository', () => {
  it('mapeia o método: password ↔ PASSWORD, email_code ↔ EMAIL_CODE', async () => {
    await challenges.create(aChallenge())
    await challenges.create(
      aChallenge({ id: 'mfa-2', tokenHash: 'hash-2', method: 'email_code' }),
    )

    const rows = await prisma.mfaChallenge.findMany({ orderBy: { id: 'asc' } })
    expect(rows.map((row) => row.method)).toEqual(['PASSWORD', 'EMAIL_CODE'])
    expect(await challenges.findByHash('hash-1')).toStrictEqual(aChallenge())
    expect((await challenges.findByHash('hash-2'))?.method).toBe('email_code')
    expect(await challenges.findByHash('outro')).toBeNull()
  })

  it('incrementAttempts é atômico: 5 chamadas em paralelo devolvem 1..5 sem repetir', async () => {
    await challenges.create(aChallenge())

    const totals = await Promise.all(
      Array.from({ length: 5 }, () => challenges.incrementAttempts('mfa-1')),
    )

    expect([...totals].sort()).toEqual([1, 2, 3, 4, 5])
    expect(await challenges.incrementAttempts('nao-existe')).toBe(0)
  })

  it('markUsed é atômico: duas chamadas simultâneas, exatamente um true', async () => {
    await challenges.create(aChallenge())

    const results = await Promise.all([
      challenges.markUsed('mfa-1', NOW),
      challenges.markUsed('mfa-1', NOW),
    ])

    expect(results.filter(Boolean)).toHaveLength(1)
    expect((await challenges.findByHash('hash-1'))?.usedAt).toEqual(NOW)
    expect(await challenges.markUsed('nao-existe', NOW)).toBe(false)
  })
})
