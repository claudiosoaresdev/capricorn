import { createPrismaClient } from '../client.ts'
import type { PrismaClient } from '../generated/client.ts'
import { testDatabaseUrl } from './test-database-url.ts'

export function createTestPrisma(): PrismaClient {
  return createPrismaClient(testDatabaseUrl())
}

/** Esvazia todas as tabelas do schema (menos o histórico de migrações). */
export async function truncateAll(prisma: PrismaClient): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
  const list = tables.map(({ tablename }) => `"${tablename}"`).join(', ')
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} CASCADE`)
}
