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
      capri: null,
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
              leaderMode: 'auto',
              leaderSetByName: null,
              createdByName: 'id-1',
              createdAt: expect.any(String),
              agents: [
                {
                  id: agent.id,
                  name: 'Iara',
                  rank: 'recruit',
                  iconFace: 4,
                  iconScheme: 'a',
                  roleTitle: 'Arquiteto de software',
                  canLeadSquad: true,
                  hiredAt: expect.any(String),
                  status: 'new',
                },
              ],
              waitingTasks: 0,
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
    expect(response.json()).toEqual({ capri: null, teams: [] })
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

describe('rotas da ficha do agente', () => {
  let userId: string

  async function signedIn(role: Role, projectIds: string[] = []) {
    t = await buildTestApp()
    userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
    await t.deps.memberships.create({
      id: 'm-ana',
      userId,
      companyId: 'acme',
      role,
      projectIds,
    })
    seedSquad(t.agents, { id: 'sq-1', name: 'Core', sector: 'technology' })
    seedAgent(t.agents, {
      id: 'agent-1',
      name: 'Iara',
      iconFace: 4,
      iconScheme: 'a',
      roleId: 'technology.qa',
      sector: 'technology',
      personality,
      modelId: 'haiku-5.5',
      workModelId: 'haiku-5.5',
      squadId: 'sq-1',
      hiredAt: new Date('2026-11-27T12:00:00Z'),
      hiredByUserId: userId,
    })
    seedAgent(t.agents, {
      id: 'capri-1',
      name: 'Capri',
      rank: 'legend',
      roleId: 'board.director',
      sector: 'board',
    })
    seedAgent(t.agents, { id: 'agent-beta', name: 'Beta', companyId: 'beta' })
    return (await seedSession(t.deps, { userId })).accessToken
  }

  const AGENT = `${BASE}/agents/agent-1`

  it('member get → 200 with canEdit false', async () => {
    const token = await signedIn('member')

    const response = await t.call({ method: 'GET', url: AGENT, token })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      id: 'agent-1',
      name: 'Iara',
      iconFace: 4,
      iconScheme: 'a',
      rank: 'recruit',
      rankLocked: false,
      role: expect.objectContaining({
        id: 'technology.qa',
        sector: 'technology',
      }),
      squad: { id: 'sq-1', name: 'Core' },
      personality,
      modelId: 'haiku-5.5',
      workModelId: 'haiku-5.5',
      models: [
        expect.objectContaining({ id: 'haiku-5.5', locked: false }),
        expect.objectContaining({ id: 'sonnet-5.5', locked: true }),
        expect.objectContaining({ id: 'opus-5.5', locked: true }),
      ],
      score: null,
      tasksDone: 0,
      hiredAt: '2026-11-27T12:00:00.000Z',
      hiredBy: { name: 'Ana' },
      memory: {
        profile: { company: [], people: [], work: [] },
        updatedAt: null,
      },
      canEdit: false,
    })
  })

  it('get agent of another company → 404 not_found', async () => {
    const token = await signedIn('owner')

    const response = await t.call({
      method: 'GET',
      url: `${BASE}/agents/agent-beta`,
      token,
    })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({
      code: 'not_found',
      message: 'Agente não encontrado.',
    })
  })

  it('member patch → 403 forbidden', async () => {
    const token = await signedIn('member')

    const response = await t.call({
      method: 'PATCH',
      url: AGENT,
      token,
      payload: { name: 'Lia' },
    })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toEqual({
      code: 'forbidden',
      message: 'Só Dono e Admin editam esta ficha.',
    })
  })

  it('admin patch returns the new detail and the events list it', async () => {
    const token = await signedIn('admin')

    const patched = await t.call({
      method: 'PATCH',
      url: AGENT,
      token,
      payload: {
        name: ' Iara  Lima ',
        personality: { ...personality, tone: 'warm' },
      },
    })
    const events = await t.call({
      method: 'GET',
      url: `${AGENT}/events`,
      token,
    })

    expect(patched.statusCode).toBe(200)
    expect(patched.json()).toMatchObject({
      name: 'Iara Lima',
      personality: { tone: 'warm' },
      canEdit: true,
    })
    expect(events.statusCode).toBe(200)
    expect(events.json()).toEqual({
      items: [
        {
          action: 'agent.personality_changed',
          actorName: 'Ana',
          at: expect.any(String),
          metadata: { from: personality, to: { ...personality, tone: 'warm' } },
        },
        {
          action: 'agent.renamed',
          actorName: 'Ana',
          at: expect.any(String),
          metadata: { from: 'Iara', to: 'Iara Lima' },
        },
      ],
    })
  })

  it('patch errors: 409 name_taken, 422 name_fixed, 422 model_above_rank, 422 invalid_request', async () => {
    const token = await signedIn('owner')
    const patch = (url: string, payload: object) =>
      t.call({ method: 'PATCH', url, token, payload })

    const taken = await patch(AGENT, { name: 'CAPRI' })
    const fixed = await patch(`${BASE}/agents/capri-1`, { name: 'Caprinha' })
    const above = await patch(AGENT, { modelId: 'opus-5.5' })
    const unknown = await patch(AGENT, { modelId: 'gpt-9' })

    expect(taken.statusCode).toBe(409)
    expect(taken.json()).toMatchObject({ code: 'name_taken' })
    expect(fixed.statusCode).toBe(422)
    expect(fixed.json()).toMatchObject({ code: 'name_fixed' })
    expect(above.statusCode).toBe(422)
    expect(above.json()).toEqual({
      code: 'model_above_rank',
      message: 'Modelo acima do rank de Iara.',
    })
    expect(unknown.statusCode).toBe(422)
    expect(unknown.json()).toMatchObject({ code: 'invalid_request' })
  })

  it('history hides chats of projects the member is not in', async () => {
    const token = await signedIn('member', ['p1'])
    for (const [id, name] of [
      ['p1', 'Site'],
      ['p2', 'App'],
    ] as const) {
      await t.agents.projects.create({ id, companyId: 'acme', name })
      const chat = await t.agents.chats.findOrCreate({
        companyId: 'acme',
        projectId: id,
        agentId: 'agent-1',
        userId,
      })
      await t.agents.chatMessages.create({
        chatId: chat.id,
        role: 'agent',
        text: `olá do ${name}`,
        status: 'done',
        createdAt: new Date('2026-11-27T12:00:00Z'),
      })
    }
    t.agents.data.userNames.set(userId, 'Ana')

    const response = await t.call({
      method: 'GET',
      url: `${AGENT}/history?limit=5`,
      token,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      items: [
        {
          chatId: expect.any(String),
          projectId: 'p1',
          projectName: 'Site',
          personName: 'Ana',
          lastMessage: 'olá do Site',
          at: '2026-11-27T12:00:00.000Z',
        },
      ],
    })
  })
})
