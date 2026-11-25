import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { NOW, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaRecoveryCodeRepository } from './prisma-recovery-code.repository.ts'

const prisma = createTestPrisma()
const recoveryCodes = new PrismaRecoveryCodeRepository(prisma)

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
  await seedUser(prisma, { id: 'user-bia', email: 'bia@exemplo.com' })
})
afterAll(() => prisma.$disconnect())

describe('PrismaRecoveryCodeRepository', () => {
  it('replaceAll de códigos de recuperação apaga os antigos', async () => {
    await recoveryCodes.replaceAll('user-ana', ['a1', 'a2'])
    await recoveryCodes.replaceAll('user-bia', ['b1'])

    await recoveryCodes.replaceAll('user-ana', ['a3', 'a4', 'a5'])

    expect(await recoveryCodes.findUnused('user-ana', 'a1')).toBeNull()
    expect(await recoveryCodes.countUnused('user-ana')).toBe(3)
    expect(await recoveryCodes.countUnused('user-bia')).toBe(1)
  })

  it('replaceAll roda numa transação: se a gravação falha, os antigos ficam', async () => {
    await recoveryCodes.replaceAll('user-ana', ['a1', 'a2'])
    await recoveryCodes.replaceAll('user-bia', ['b1'])

    // 'b1' já é de outra pessoa: o hash é único e a gravação falha
    await expect(
      recoveryCodes.replaceAll('user-ana', ['a3', 'b1']),
    ).rejects.toThrow()

    expect(await recoveryCodes.findUnused('user-ana', 'a1')).not.toBeNull()
    expect(await recoveryCodes.countUnused('user-ana')).toBe(2)
  })

  it('findUnused acha pelo hash só se for da pessoa e não usado', async () => {
    await recoveryCodes.replaceAll('user-ana', ['a1'])

    const code = await recoveryCodes.findUnused('user-ana', 'a1')

    expect(code).toStrictEqual({
      id: expect.any(String) as string,
      userId: 'user-ana',
      codeHash: 'a1',
      usedAt: null,
    })
    expect(await recoveryCodes.findUnused('user-bia', 'a1')).toBeNull()
  })

  it('markUsed é atômico: duas chamadas simultâneas, exatamente um true', async () => {
    await recoveryCodes.replaceAll('user-ana', ['a1', 'a2'])
    const code = await recoveryCodes.findUnused('user-ana', 'a1')
    const id = code?.id ?? ''

    const results = await Promise.all([
      recoveryCodes.markUsed(id, NOW),
      recoveryCodes.markUsed(id, NOW),
    ])

    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await recoveryCodes.findUnused('user-ana', 'a1')).toBeNull()
    expect(await recoveryCodes.countUnused('user-ana')).toBe(1)
    expect(await recoveryCodes.markUsed('nao-existe', NOW)).toBe(false)
  })
})
