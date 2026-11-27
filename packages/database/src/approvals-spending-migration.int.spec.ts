import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { testDatabaseUrl } from './testing/test-database-url.ts'

const MIGRATIONS = fileURLToPath(
  new URL('../prisma/migrations', import.meta.url),
)
const TARGET = readdirSync(MIGRATIONS).find((name) =>
  name.endsWith('_approvals_spending'),
)!
const SCHEMA = 'approvals_spending_backfill'

const migrationSql = (name: string) =>
  readFileSync(`${MIGRATIONS}/${name}/migration.sql`, 'utf8')

/**
 * Aplica as migrações anteriores num schema à parte, grava execuções antigas e roda a migração dos
 * pedidos e limites por cima, como no banco de quem já usava o Capricorn.
 */
describe('approvals_spending migration', () => {
  const client = new pg.Client({ connectionString: testDatabaseUrl() })

  beforeAll(async () => {
    await client.connect()
    await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`)
    await client.query(`CREATE SCHEMA ${SCHEMA}`)
    await client.query(`SET search_path TO ${SCHEMA}`)
    const before = readdirSync(MIGRATIONS)
      .filter((name) => name < TARGET && !name.endsWith('.toml'))
      .sort()
    for (const name of before) await client.query(migrationSql(name))
    await client.query(`
      INSERT INTO "User" (id, email, name, "passwordHash") VALUES ('u1', 'a@a.com', 'Ana', 'h');
      INSERT INTO "Company" (id, name) VALUES ('c1', 'Acme');
      INSERT INTO "Project" (id, "companyId", name) VALUES ('p1', 'c1', 'Site');
      INSERT INTO "Team" (id, "companyId", sector) VALUES ('t1', 'c1', 'engineering');
      INSERT INTO "Squad" (id, "companyId", "teamId", name) VALUES ('s1', 'c1', 't1', 'Alfa');
      INSERT INTO "Agent" (id, "companyId", name, "nameKey", "squadId") VALUES
        ('a-squad', 'c1', 'Bia', 'bia', 's1'),
        ('a-free', 'c1', 'Cau', 'cau', NULL);
      INSERT INTO "Chat" (id, "companyId", "projectId", "agentId", "userId") VALUES
        ('ch1', 'c1', 'p1', 'a-squad', 'u1'),
        ('ch2', 'c1', 'p1', 'a-free', 'u1');
      INSERT INTO "Run" (id, "companyId", "projectId", "agentId", "chatId") VALUES
        ('r-squad', 'c1', 'p1', 'a-squad', 'ch1'),
        ('r-free', 'c1', 'p1', 'a-free', 'ch2');`)
    await client.query(migrationSql(TARGET))
  })

  afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`)
    await client.end()
  })

  it('backfills the squad of old runs with the agent current squad', async () => {
    const { rows } = await client.query(
      `SELECT id, "squadId" FROM "Run" ORDER BY id`,
    )

    expect(rows).toStrictEqual([
      { id: 'r-free', squadId: null },
      { id: 'r-squad', squadId: 's1' },
    ])
  })

  it('gives existing companies the default time zone', async () => {
    const { rows } = await client.query(`SELECT "timeZone" FROM "Company"`)

    expect(rows).toStrictEqual([{ timeZone: 'America/Sao_Paulo' }])
  })

  it('allows a single company-wide limit through the partial unique index', async () => {
    const insert = (id: string, squadId: string | null) =>
      client.query(
        `INSERT INTO "SpendingLimit" (id, "companyId", "squadId", "amountUsd", "updatedAt", "updatedByUserId")
         VALUES ($1, 'c1', $2, 10, now(), 'u1')`,
        [id, squadId],
      )
    await insert('l1', null)

    await expect(insert('l2', null)).rejects.toThrow(
      /SpendingLimit_one_company_limit/,
    )
    await insert('l3', 's1')
  })
})
