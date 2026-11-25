import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import type { PairingCode } from '@capricorn/auth'

import { minutesFrom, NOW, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaPairingCodeRepository } from './prisma-pairing-code.repository.ts'

const prisma = createTestPrisma()
const pairingCodes = new PrismaPairingCodeRepository(prisma)

function aCode(overrides: Partial<PairingCode> = {}): PairingCode {
  return {
    id: 'pc-1',
    userId: 'user-ana',
    originSessionId: 'session-1',
    codeHash: 'hash-1',
    expiresAt: minutesFrom(NOW, 2),
    usedAt: null,
    createdSessionId: null,
    ...overrides,
  }
}

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
})
afterAll(() => prisma.$disconnect())

describe('PrismaPairingCodeRepository', () => {
  it('grava e acha pelo id e pelo hash', async () => {
    await pairingCodes.create(aCode())

    expect(await pairingCodes.findById('pc-1')).toStrictEqual(aCode())
    expect(await pairingCodes.findByHash('hash-1')).toStrictEqual(aCode())
    expect(await pairingCodes.findById('nao-existe')).toBeNull()
    expect(await pairingCodes.findByHash('outro')).toBeNull()
  })

  it('markUsed é atômico e grava a sessão criada', async () => {
    await pairingCodes.create(aCode())

    const results = await Promise.all([
      pairingCodes.markUsed('pc-1', NOW, 'session-a'),
      pairingCodes.markUsed('pc-1', NOW, 'session-b'),
    ])

    expect(results.filter(Boolean)).toHaveLength(1)
    const code = await pairingCodes.findById('pc-1')
    expect(code?.usedAt).toEqual(NOW)
    expect(['session-a', 'session-b']).toContain(code?.createdSessionId)
    expect(await pairingCodes.markUsed('nao-existe', NOW, 'session-c')).toBe(
      false,
    )
  })
})
