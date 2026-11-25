import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import type { LoginCode } from '@capricorn/auth'

import { minutesFrom, NOW, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaLoginCodeRepository } from './prisma-login-code.repository.ts'

const prisma = createTestPrisma()
const loginCodes = new PrismaLoginCodeRepository(prisma)

function aCode(overrides: Partial<LoginCode> = {}): LoginCode {
  return {
    id: 'lc-1',
    userId: 'user-ana',
    codeHash: 'hash-1',
    expiresAt: minutesFrom(NOW, 10),
    attempts: 0,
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

describe('PrismaLoginCodeRepository', () => {
  it('findActiveForUser devolve o código ativo mais recente da pessoa', async () => {
    await loginCodes.create(
      aCode({ id: 'antigo', expiresAt: minutesFrom(NOW, 5) }),
    )
    await loginCodes.create(aCode({ id: 'recente' }))
    await loginCodes.create(
      aCode({ id: 'usado', expiresAt: minutesFrom(NOW, 20), usedAt: NOW }),
    )
    await loginCodes.create(aCode({ id: 'expira-agora', expiresAt: NOW }))
    await loginCodes.create(
      aCode({
        id: 'da-bia',
        userId: 'user-bia',
        expiresAt: minutesFrom(NOW, 30),
      }),
    )

    expect(await loginCodes.findActiveForUser('user-ana', NOW)).toStrictEqual(
      aCode({ id: 'recente' }),
    )
    expect(
      await loginCodes.findActiveForUser('user-ana', minutesFrom(NOW, 10)),
    ).toBeNull()
  })

  it('incrementAttempts é atômico: 5 chamadas em paralelo devolvem 1..5 sem repetir', async () => {
    await loginCodes.create(aCode())

    const totals = await Promise.all(
      Array.from({ length: 5 }, () => loginCodes.incrementAttempts('lc-1')),
    )

    expect([...totals].sort()).toEqual([1, 2, 3, 4, 5])
    expect(
      (await loginCodes.findActiveForUser('user-ana', NOW))?.attempts,
    ).toBe(5)
    expect(await loginCodes.incrementAttempts('nao-existe')).toBe(0)
  })

  it('markUsed é atômico: duas chamadas simultâneas, exatamente um true', async () => {
    await loginCodes.create(aCode())

    const results = await Promise.all([
      loginCodes.markUsed('lc-1', NOW),
      loginCodes.markUsed('lc-1', NOW),
    ])

    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await loginCodes.markUsed('nao-existe', NOW)).toBe(false)
    expect(await loginCodes.findActiveForUser('user-ana', NOW)).toBeNull()
  })

  it('invalidateActive marca como usados só os códigos não usados da pessoa', async () => {
    const earlier = minutesFrom(NOW, -1)
    await loginCodes.create(aCode({ id: 'a' }))
    await loginCodes.create(aCode({ id: 'b', usedAt: earlier }))
    await loginCodes.create(aCode({ id: 'da-bia', userId: 'user-bia' }))

    await loginCodes.invalidateActive('user-ana', NOW)

    const rows = await prisma.loginCode.findMany({ orderBy: { id: 'asc' } })
    expect(rows.map((row) => [row.id, row.usedAt])).toEqual([
      ['a', NOW],
      ['b', earlier],
      ['da-bia', null],
    ])
  })
})
