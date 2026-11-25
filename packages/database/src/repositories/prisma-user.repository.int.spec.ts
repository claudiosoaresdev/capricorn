import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { aUser, NOW } from '../testing/fixtures.ts'
import { createTestPrisma, truncateAll } from '../testing/test-database.ts'
import { PrismaUserRepository } from './prisma-user.repository.ts'

const prisma = createTestPrisma()
const users = new PrismaUserRepository(prisma)

beforeEach(() => truncateAll(prisma))
afterAll(() => prisma.$disconnect())

describe('PrismaUserRepository', () => {
  it('grava e lê a pessoa como objeto de domínio', async () => {
    const user = aUser({ emailVerifiedAt: NOW })
    await users.create(user)

    expect(await users.findById(user.id)).toStrictEqual(user)
    expect(await users.findById('nao-existe')).toBeNull()
  })

  it('grava o e-mail normalizado', async () => {
    await users.create(aUser({ email: ' Ana@Exemplo.COM ' }))

    expect((await users.findById('user-ana'))?.email).toBe('ana@exemplo.com')
  })

  it('findByEmail usa o e-mail normalizado', async () => {
    await users.create(aUser())

    expect((await users.findByEmail(' Ana@Exemplo.COM '))?.id).toBe('user-ana')
    expect(await users.findByEmail('bia@exemplo.com')).toBeNull()
  })

  it('update troca só os campos do patch e ignora id inexistente', async () => {
    await users.create(aUser())

    await users.update('user-ana', {
      name: 'Ana Maria',
      passwordChangedAt: NOW,
    })
    await users.update('nao-existe', { name: 'Ninguém' })

    expect(await users.findById('user-ana')).toStrictEqual(
      aUser({ name: 'Ana Maria', passwordChangedAt: NOW }),
    )
  })
})
