import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { defineConfig } from 'prisma/config'

// O Prisma 7 não carrega o .env sozinho. O do monorepo fica na raiz; em CI a
// variável já vem do ambiente (e a do ambiente vence a do arquivo).
const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url))
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv)

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` não precisa de banco; migrate exige DATABASE_URL.
  datasource: { url: process.env.DATABASE_URL ?? '' },
})
