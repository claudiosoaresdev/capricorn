import { execFileSync } from 'node:child_process'

import { testDatabaseUrl } from './test-database-url.ts'

/**
 * Aplica as migrações pendentes no banco de teste antes de todos os specs.
 * `migrate deploy` em vez de `migrate reset`: não apaga o schema (o Prisma 7 bloqueia o reset quando
 * quem roda é um agente de IA) e cada spec já esvazia as tabelas no `beforeEach`.
 */
export default function setup(): void {
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    stdio: 'pipe',
  })
}
