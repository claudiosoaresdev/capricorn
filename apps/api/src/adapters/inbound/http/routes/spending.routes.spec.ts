import { afterEach, describe, expect, it } from 'vitest'

import type { Role } from '@capricorn/authz'

import { buildTestApp, type TestApp } from '../../../../testing/app.js'
import { seedSession, seedUser } from '../../../../testing/auth.js'
import { seedSquad } from '../../../../testing/hiring-world.js'
import { seedSpend } from '../../../../testing/spending-world.js'

let t: TestApp

afterEach(async () => {
  await t.app.close()
})

/** Ana na Acme (squads Docs e, na Beta, Beta) com `role`; devolve o token. */
async function ana(role: Role) {
  t = await buildTestApp()
  t.deps.companies.items.set('acme', {
    id: 'acme',
    name: 'Acme',
    createdAt: new Date(0),
  })
  seedSquad(t.agents, { id: 'docs', name: 'Squad Docs', sector: 'technology' })
  seedSquad(t.agents, {
    id: 'beta-squad',
    name: 'Beta',
    sector: 'technology',
    companyId: 'beta',
  })
  t.agents.data.agents.set('agent-1', {
    id: 'agent-1',
    companyId: 'acme',
    name: 'Iara',
  })
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role,
    projectIds: [],
  })
  return (await seedSession(t.deps, { userId })).accessToken
}

const putLimit = (
  token: string,
  payload: object,
  squadId?: string,
  companyId = 'acme',
) =>
  t.call({
    method: 'PUT',
    url: squadId
      ? `/companies/${companyId}/squads/${squadId}/spending/limit`
      : `/companies/${companyId}/spending/limit`,
    token,
    payload,
  })

describe('GET /companies/:companyId/spending', () => {
  it('membro lê os mesmos números do mês', async () => {
    const token = await ana('member')
    seedSpend(t.agents, { usd: 2.5, squadId: 'docs', at: new Date() })

    const response = await t.call({
      method: 'GET',
      url: '/companies/acme/spending',
      token,
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.company).toMatchObject({
      name: 'Acme',
      limitUsd: null,
      spentUsd: 2.5,
      state: 'unlimited',
    })
    expect(body.byKind).toEqual({ models: 0, claudeCli: 2.5, media: 0 })
    expect(body.squads).toEqual([
      {
        id: 'docs',
        name: 'Squad Docs',
        sector: 'technology',
        limitUsd: null,
        spentUsd: 2.5,
        state: 'unlimited',
      },
    ])
    expect(body.topAgents).toEqual([
      expect.objectContaining({ id: 'agent-1', name: 'Iara', spentUsd: 2.5 }),
    ])
    expect(body.month).toEqual({
      label: expect.stringMatching(/^\d{4}-\d{2}$/),
      startsAt: expect.any(String),
      renewsAt: expect.any(String),
      daysLeft: expect.any(Number),
    })
  })

  it('empresa de que a pessoa não faz parte → 404', async () => {
    const token = await ana('owner')
    const response = await t.call({
      method: 'GET',
      url: '/companies/beta/spending',
      token,
    })
    expect(response.statusCode).toBe(404)
  })
})

describe('PUT /companies/:companyId/spending/limit', () => {
  it('Dono grava o limite da empresa e recebe a visão', async () => {
    const token = await ana('owner')

    const response = await putLimit(token, { amountUsd: 100.5 })

    expect(response.statusCode).toBe(200)
    expect(response.json().company).toMatchObject({
      limitUsd: 100.5,
      state: 'ok',
    })
  })

  it('null apaga o limite', async () => {
    const token = await ana('admin')
    await putLimit(token, { amountUsd: 100 })

    const response = await putLimit(token, { amountUsd: null })

    expect(response.statusCode).toBe(200)
    expect(response.json().company.limitUsd).toBe(null)
  })

  it('membro → 403 forbidden', async () => {
    const token = await ana('member')

    const response = await putLimit(token, { amountUsd: 100 })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toEqual({
      code: 'forbidden',
      message: 'Só Dono ou Admin mudam limites.',
    })
  })

  it.each([
    [
      '3 casas decimais',
      { amountUsd: 10.005 },
      'Use no máximo 2 casas decimais.',
    ],
    ['zero', { amountUsd: 0 }, 'Use no mínimo US$ 0,01.'],
    [
      'acima de 1 milhão',
      { amountUsd: 1_000_000.01 },
      'Use no máximo US$ 1.000.000.',
    ],
    ['sem o valor', {}, expect.any(String)],
    ['texto', { amountUsd: '10' }, expect.any(String)],
  ])('%s → 422 invalid_request', async (_name, payload, message) => {
    const token = await ana('owner')

    const response = await putLimit(token, payload)

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({
      code: 'invalid_request',
      issues: [{ path: 'amountUsd', message }],
    })
  })

  it('aceita os extremos (0,01 e 1.000.000) e valores com 2 casas', async () => {
    const token = await ana('owner')
    for (const amountUsd of [0.01, 1_000_000, 0.29, 19.99]) {
      const response = await putLimit(token, { amountUsd })
      expect(response.statusCode).toBe(200)
      expect(response.json().company.limitUsd).toBe(amountUsd)
    }
  })
})

describe('PUT /companies/:companyId/squads/:squadId/spending/limit', () => {
  it('Admin grava o limite do squad', async () => {
    const token = await ana('admin')

    const response = await putLimit(token, { amountUsd: 10 }, 'docs')

    expect(response.statusCode).toBe(200)
    expect(response.json().squads[0]).toMatchObject({
      id: 'docs',
      limitUsd: 10,
    })
  })

  it('acima do limite da empresa → 422 limit_above_company', async () => {
    const token = await ana('owner')
    await putLimit(token, { amountUsd: 100 })

    const response = await putLimit(token, { amountUsd: 150 }, 'docs')

    expect(response.statusCode).toBe(422)
    expect(response.json()).toEqual({
      code: 'limit_above_company',
      message: 'Não pode passar de US$ 100,00, o limite da empresa.',
    })
  })

  it('squad de outra empresa → 404', async () => {
    const token = await ana('owner')

    const response = await putLimit(token, { amountUsd: 10 }, 'beta-squad')

    expect(response.statusCode).toBe(404)
    expect(response.json().code).toBe('not_found')
  })
})
