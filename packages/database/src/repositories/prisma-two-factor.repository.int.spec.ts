import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { NOW, seedUser } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaTwoFactorRepository } from './prisma-two-factor.repository.ts'

const prisma = createTestPrisma()
const twoFactors = new PrismaTwoFactorRepository(prisma)

beforeEach(async () => {
  await truncateAll(prisma)
  await seedUser(prisma)
})
afterAll(() => prisma.$disconnect())

describe('PrismaTwoFactorRepository', () => {
  it('upsertPending grava o segredo pendente', async () => {
    await twoFactors.upsertPending('user-ana', 'cifrado-1')

    expect(await twoFactors.findByUser('user-ana')).toStrictEqual({
      userId: 'user-ana',
      secretEncrypted: 'cifrado-1',
      enabledAt: null,
      lastUsedStep: null,
      createdAt: expect.any(Date) as Date,
    })
    expect(await twoFactors.findByUser('nao-existe')).toBeNull()
  })

  it('upsertPending troca o segredo e volta a pendente', async () => {
    await twoFactors.upsertPending('user-ana', 'cifrado-1')
    await twoFactors.enable('user-ana', NOW, 100)

    await twoFactors.upsertPending('user-ana', 'cifrado-2')

    expect(await twoFactors.findByUser('user-ana')).toMatchObject({
      secretEncrypted: 'cifrado-2',
      enabledAt: null,
      lastUsedStep: null,
    })
  })

  it('enable grava enabledAt e o passo usado; ignora pessoa sem registro', async () => {
    await twoFactors.upsertPending('user-ana', 'cifrado-1')

    expect(await twoFactors.enable('user-ana', NOW, 100)).toBe(true)
    expect(await twoFactors.enable('nao-existe', NOW, 100)).toBe(false)

    expect(await twoFactors.findByUser('user-ana')).toMatchObject({
      enabledAt: NOW,
      lastUsedStep: 100,
    })
  })

  it('enable só liga o que está pendente: duas chamadas simultâneas, exatamente um true', async () => {
    await twoFactors.upsertPending('user-ana', 'cifrado-1')

    const results = await Promise.all([
      twoFactors.enable('user-ana', NOW, 100),
      twoFactors.enable('user-ana', new Date(NOW.getTime() + 1000), 101),
    ])

    expect(results.sort()).toEqual([false, true])
    expect(await twoFactors.enable('user-ana', NOW, 102)).toBe(false)
  })

  it('setLastUsedStep só avança: duas chamadas simultâneas com o mesmo passo, exatamente um true', async () => {
    await twoFactors.upsertPending('user-ana', 'cifrado-1')

    const results = await Promise.all([
      twoFactors.setLastUsedStep('user-ana', 10),
      twoFactors.setLastUsedStep('user-ana', 10),
    ])

    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await twoFactors.setLastUsedStep('user-ana', 9)).toBe(false)
    expect(await twoFactors.setLastUsedStep('user-ana', 11)).toBe(true)
    expect((await twoFactors.findByUser('user-ana'))?.lastUsedStep).toBe(11)
    expect(await twoFactors.setLastUsedStep('nao-existe', 12)).toBe(false)
  })

  it('remove apaga o registro; sem registro não falha', async () => {
    await twoFactors.upsertPending('user-ana', 'cifrado-1')

    await twoFactors.remove('user-ana')
    await twoFactors.remove('user-ana')

    expect(await twoFactors.findByUser('user-ana')).toBeNull()
  })
})
