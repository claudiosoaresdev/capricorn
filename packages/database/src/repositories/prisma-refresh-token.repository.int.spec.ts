import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import type { RefreshToken } from '@capricorn/auth'

import { minutesFrom, NOW, seedSession, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaRefreshTokenRepository } from './prisma-refresh-token.repository.ts'

const prisma = createTestPrisma()
const refreshTokens = new PrismaRefreshTokenRepository(prisma)

function aToken(overrides: Partial<RefreshToken> = {}): RefreshToken {
  return {
    id: 'rt-1',
    sessionId: 'session-1',
    tokenHash: 'hash-1',
    createdAt: NOW,
    expiresAt: minutesFrom(NOW, 60),
    usedAt: null,
    replacedById: null,
    ...overrides,
  }
}

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
  await seedSession(prisma)
})
afterAll(() => prisma.$disconnect())

describe('PrismaRefreshTokenRepository', () => {
  it('grava e acha pelo hash', async () => {
    await refreshTokens.create(aToken())

    expect(await refreshTokens.findByHash('hash-1')).toStrictEqual(aToken())
    expect(await refreshTokens.findByHash('outro')).toBeNull()
  })

  it('markUsed é atômico: duas chamadas simultâneas, exatamente um true', async () => {
    await refreshTokens.create(aToken())

    const results = await Promise.all([
      refreshTokens.markUsed('rt-1', NOW, 'rt-2'),
      refreshTokens.markUsed('rt-1', NOW, 'rt-3'),
    ])

    expect(results.filter(Boolean)).toHaveLength(1)
    const token = await refreshTokens.findByHash('hash-1')
    expect(token?.usedAt).toEqual(NOW)
    expect(['rt-2', 'rt-3']).toContain(token?.replacedById)
  })

  it('markUsed devolve false para token já usado ou inexistente', async () => {
    await refreshTokens.create(aToken({ usedAt: NOW, replacedById: 'rt-0' }))

    expect(await refreshTokens.markUsed('rt-1', NOW, 'rt-2')).toBe(false)
    expect(await refreshTokens.markUsed('nao-existe', NOW, 'rt-2')).toBe(false)
    expect((await refreshTokens.findByHash('hash-1'))?.replacedById).toBe(
      'rt-0',
    )
  })
})
