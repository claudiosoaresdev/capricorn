import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { testDatabaseUrl } from './testing/test-database-url.ts'

const MIGRATIONS = fileURLToPath(
  new URL('../prisma/migrations', import.meta.url),
)
const HIRING = readdirSync(MIGRATIONS).find((name) =>
  name.endsWith('_agents_hiring'),
)!
const SCHEMA = 'agents_hiring_backfill'

const migrationSql = (name: string) =>
  readFileSync(`${MIGRATIONS}/${name}/migration.sql`, 'utf8')

/**
 * Aplica as migrações anteriores num schema à parte, grava uma Capri do marco 1 e roda a migração da
 * contratação por cima, como no banco de quem já usava o Capricorn.
 */
describe('agents_hiring migration', () => {
  const client = new pg.Client({ connectionString: testDatabaseUrl() })

  beforeAll(async () => {
    await client.connect()
    await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`)
    await client.query(`CREATE SCHEMA ${SCHEMA}`)
    await client.query(`SET search_path TO ${SCHEMA}`)
    const before = readdirSync(MIGRATIONS)
      .filter((name) => name < HIRING && !name.endsWith('.toml'))
      .sort()
    for (const name of before) await client.query(migrationSql(name))
    await client.query(`
      INSERT INTO "Company" (id, name) VALUES ('c1', 'Acme'), ('c2', 'Beta');
      INSERT INTO "Agent" (id, "companyId", name, rank, "rankLocked") VALUES
        ('capri-1', 'c1', 'Capri', 'LEGEND', true),
        ('capri-2', 'c2', 'Capri', 'LEGEND', true);`)
    await client.query(migrationSql(HIRING))
  })

  afterAll(async () => {
    await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`)
    await client.end()
  })

  it('migration backfills Capri', async () => {
    const { rows } = await client.query(
      `SELECT id, "nameKey", "roleId", sector, "modelId", "workModelId", "iconFace", "squadId", "hiredAt"
       FROM "Agent" ORDER BY id`,
    )

    expect(rows).toEqual(
      ['capri-1', 'capri-2'].map((id) => ({
        id,
        nameKey: 'capri',
        roleId: 'board.director',
        sector: 'board',
        modelId: 'sonnet-5.5',
        workModelId: 'sonnet-5.5',
        iconFace: null,
        squadId: null,
        hiredAt: expect.any(Date),
      })),
    )
  })

  it('makes nameKey required and unique per company', async () => {
    await expect(
      client.query(
        `INSERT INTO "Agent" (id, "companyId", name, "nameKey") VALUES ('x', 'c1', 'CAPRI', 'capri')`,
      ),
    ).rejects.toThrow(/Agent_companyId_nameKey_key/)
    await expect(
      client.query(
        `INSERT INTO "Agent" (id, "companyId", name) VALUES ('y', 'c1', 'Iara')`,
      ),
    ).rejects.toThrow(/nameKey/)
  })
})
