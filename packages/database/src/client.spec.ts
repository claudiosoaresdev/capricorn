import { describe, expect, it } from 'vitest'

import { createPrismaClient } from './client.ts'

describe('createPrismaClient', () => {
  it('cria um cliente com os modelos do schema, sem abrir conexão', async () => {
    const prisma = createPrismaClient(
      'postgresql://capricorn:capricorn@localhost:1/capricorn',
    )

    expect(prisma.user).toBeDefined()
    expect(prisma.session).toBeDefined()
    expect(prisma.refreshToken).toBeDefined()
    expect(prisma.auditEvent).toBeDefined()

    await prisma.$disconnect()
  })

  it('usa a URL recebida: falha ao consultar um banco inacessível', async () => {
    const prisma = createPrismaClient(
      'postgresql://capricorn:capricorn@localhost:1/capricorn',
    )

    await expect(prisma.$queryRaw`SELECT 1`).rejects.toThrow()

    await prisma.$disconnect()
  })
})
