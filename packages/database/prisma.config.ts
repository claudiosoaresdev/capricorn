import { existsSync } from 'node:fs'

import { defineConfig } from 'prisma/config'

// O Prisma 7 não carrega o .env sozinho; em CI a variável já vem do ambiente.
if (existsSync('.env')) process.loadEnvFile('.env')

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` não precisa de banco; migrate exige DATABASE_URL.
  datasource: { url: process.env.DATABASE_URL ?? '' },
})
