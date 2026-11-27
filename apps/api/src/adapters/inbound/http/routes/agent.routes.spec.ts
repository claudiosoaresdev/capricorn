import { afterEach, describe, expect, it } from 'vitest'

import { ROLE_CATALOG } from '@capricorn/agents'
import type { Role } from '@capricorn/authz'

import { buildTestApp, type TestApp } from '../../../../testing/app.js'
import { seedSession, seedUser } from '../../../../testing/auth.js'
import { seedAgent, seedSquad } from '../../../../testing/hiring-world.js'

let t: TestApp

afterEach(async () => {
  await t.app.close()
})

async function personWith(role: Role): Promise<string> {
  t = await buildTestApp()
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

const BASE = '/companies/acme'

const personality = {
  tone: 'direct',
  pace: 'concise',
  stance: 'bold',
  reporting: 'bullets',
  blurb: '“Vai direto ao ponto.”',
}

const hireBody = (overrides: object = {}) => ({
  roleId: 'technology.qa',
  name: 'Iara',
  iconFace: 4,
  iconScheme: 'a',
  personality,
  squad: { newName: 'Core' },
  ...overrides,
})

const roleBody = {
  title: 'Analista de SEO',
  sector: 'marketing',
  summary: 'Faz o site aparecer na busca.',
  responsibilities: ['Audita o site'],
  tools: ['Read'],
  starterSkills: [],
  canLeadSquad: false,
}

describe('rotas de contratação', () => {
  it('member GET /roles → 200', async () => {
    const token = await personWith('member')

    const response = await t.call({
      method: 'GET',
      url: `${BASE}/roles`,
      token,
    })

    expect(response.statusCode).toBe(200)
    const { roles } = response.json<{
      roles: { id: string; origin: string }[]
    }>()
    expect(roles).toHaveLength(ROLE_CATALOG.filter((r) => r.hireable).length)
    expect(roles.every((r) => r.origin === 'catalog')).toBe(true)
  })

  it('create role appears in GET /roles with origin company', async () => {
    const token = await personWith('admin')

    const created = await t.call({
      method: 'POST',
      url: `${BASE}/roles`,
      token,
      payload: { ...roleBody, title: '  Analista de SEO ' },
    })

    expect(created.statusCode).toBe(201)
    const { role } = created.json<{ role: { id: string } }>()
    expect(role).toEqual({
      id: expect.any(String),
      ...roleBody,
      hireable: true,
      origin: 'company',
    })
    const list = await t.call({ method: 'GET', url: `${BASE}/roles`, token })
    expect(list.json<{ roles: unknown[] }>().roles.at(-1)).toEqual(role)
  })

  it('POST /roles com setor da Diretoria ou sem responsabilidades → 422', async () => {
    const token = await personWith('owner')

    for (const payload of [
      { ...roleBody, sector: 'board' },
      { ...roleBody, responsibilities: [] },
      { ...roleBody, summary: 'x'.repeat(141) },
    ]) {
      const response = await t.call({
        method: 'POST',
        url: `${BASE}/roles`,
        token,
        payload,
      })
      expect(response.statusCode).toBe(422)
      expect(response.json()).toMatchObject({ code: 'invalid_request' })
    }
  })

  it('POST /hires/draw devolve o sorteio sem gravar', async () => {
    const token = await personWith('admin')

    const response = await t.call({
      method: 'POST',
      url: `${BASE}/hires/draw`,
      token,
      payload: { roleId: 'technology.qa' },
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      name: expect.any(String),
      iconFace: expect.any(Number),
      iconScheme: expect.stringMatching(/^[ab]$/),
      personality: expect.objectContaining({ blurb: expect.any(String) }),
      reportSample: expect.any(String),
      modelId: 'haiku-5.5',
    })
    expect(t.agents.data.agents.size).toBe(0)
  })

  it('POST /hires/draw com função desconhecida → 404 not_found', async () => {
    const token = await personWith('admin')

    const response = await t.call({
      method: 'POST',
      url: `${BASE}/hires/draw`,
      token,
      payload: { roleId: 'nada' },
    })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({ code: 'not_found' })
  })

  it('POST /agents contrata e GET /teams mostra o squad com o líder', async () => {
    const token = await personWith('owner')

    const hired = await t.call({
      method: 'POST',
      url: `${BASE}/agents`,
      token,
      payload: hireBody({
        roleId: 'technology.software-architect',
        name: ' Iara ',
      }),
    })

    expect(hired.statusCode).toBe(201)
    const { agent } = hired.json<{
      agent: { id: string; name: string; squadId: string }
    }>()
    expect(agent).toEqual({
      id: expect.any(String),
      name: 'Iara',
      squadId: expect.any(String),
    })

    const teams = await t.call({ method: 'GET', url: `${BASE}/teams`, token })
    expect(teams.statusCode).toBe(200)
    expect(teams.json()).toEqual({
      teams: [
        {
          id: expect.any(String),
          sector: 'technology',
          label: 'Tecnologia',
          squads: [
            {
              id: agent.squadId,
              name: 'Core',
              leader: { id: agent.id, name: 'Iara', rank: 'recruit' },
              agents: [
                {
                  id: agent.id,
                  name: 'Iara',
                  rank: 'recruit',
                  iconFace: 4,
                  iconScheme: 'a',
                  roleTitle: 'Arquiteto de software',
                },
              ],
            },
          ],
        },
      ],
    })
  })

  it('member GET /teams → 200', async () => {
    const token = await personWith('member')

    const response = await t.call({
      method: 'GET',
      url: `${BASE}/teams`,
      token,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ teams: [] })
  })

  it('hire without squad → 422 squad_required', async () => {
    const token = await personWith('admin')

    const response = await t.call({
      method: 'POST',
      url: `${BASE}/agents`,
      token,
      payload: hireBody({ squad: undefined }),
    })

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ code: 'squad_required' })
  })

  it('hire with squad of another sector → 422 squad_required', async () => {
    const token = await personWith('admin')
    seedSquad(t.agents, { id: 'sq-mkt', name: 'Growth', sector: 'marketing' })

    const response = await t.call({
      method: 'POST',
      url: `${BASE}/agents`,
      token,
      payload: hireBody({ squad: { id: 'sq-mkt' } }),
    })

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ code: 'squad_required' })
    expect(t.agents.data.agents.size).toBe(0)
  })

  it('hire with "  iara" when Iara exists → 409 name_taken', async () => {
    const token = await personWith('admin')
    seedAgent(t.agents, { id: 'a-iara', name: 'Iara' })

    const response = await t.call({
      method: 'POST',
      url: `${BASE}/agents`,
      token,
      payload: hireBody({ name: '  iara' }),
    })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual({
      code: 'name_taken',
      message: 'Já existe um agente ativo com esse nome.',
    })
  })

  it('hire named Capri → 409 name_taken', async () => {
    const token = await personWith('admin')

    const response = await t.call({
      method: 'POST',
      url: `${BASE}/agents`,
      token,
      payload: hireBody({ name: 'Capri' }),
    })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ code: 'name_taken' })
  })

  it('squad novo com nome em uso → 409 squad_name_taken', async () => {
    const token = await personWith('admin')
    seedSquad(t.agents, { id: 'sq-core', name: 'Core', sector: 'technology' })

    const response = await t.call({
      method: 'POST',
      url: `${BASE}/agents`,
      token,
      payload: hireBody(),
    })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({ code: 'squad_name_taken' })
    expect(t.agents.data.agents.size).toBe(0)
  })

  it('rosto fora de 1–16 → 422 invalid_request', async () => {
    const token = await personWith('admin')

    const response = await t.call({
      method: 'POST',
      url: `${BASE}/agents`,
      token,
      payload: hireBody({ iconFace: 17 }),
    })

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ code: 'invalid_request' })
  })

  it.each([
    ['/agents', hireBody()],
    ['/hires/draw', { roleId: 'technology.qa' }],
    ['/roles', roleBody],
  ])('member POST %s → 403 forbidden', async (path, payload) => {
    const token = await personWith('member')

    const response = await t.call({
      method: 'POST',
      url: `${BASE}${path}`,
      token,
      payload,
    })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toEqual({
      code: 'forbidden',
      message: 'Só Dono e Admin contratam agentes.',
    })
    expect(t.agents.data.agents.size).toBe(0)
    expect(t.agents.data.agentRoles.size).toBe(0)
  })

  it('empresa de que a pessoa não faz parte → 404', async () => {
    const token = await personWith('owner')

    const response = await t.call({
      method: 'GET',
      url: '/companies/outra/roles',
      token,
    })

    expect(response.statusCode).toBe(404)
  })
})
