import { afterEach, describe, expect, it } from 'vitest'

import type { Role } from '@capricorn/authz'

import type { HireApprovalPayload } from '../../../../application/services/hire-candidate.js'
import { seedAgentWorld } from '../../../../testing/agent-world.js'
import { buildTestApp, type TestApp } from '../../../../testing/app.js'
import { seedSession, seedUser } from '../../../../testing/auth.js'
import { seedAgent } from '../../../../testing/hiring-world.js'

let t: TestApp

afterEach(async () => {
  await t.app.close()
})

const payload: HireApprovalPayload = {
  proposal: {
    roleId: 'marketing.copywriter',
    squad: { newName: 'Growth' },
    reason: 'Falta redator',
  },
  candidate: {
    name: 'Kim',
    iconFace: 4,
    iconScheme: 'b',
    personality: {
      tone: 'warm',
      pace: 'concise',
      stance: 'bold',
      reporting: 'bullets',
      blurb: 'Calorosa.',
    },
    reportSample: '• Oi',
    modelId: 'haiku-5.5',
  },
  role: { id: 'marketing.copywriter', title: 'Redator', sector: 'marketing' },
  squadName: 'Growth',
}

/** Ana na Acme com `role`, com um pedido pendente em `p1` e outro em `p2`; devolve o token. */
async function ana(role: Role, projectIds: string[] = []) {
  t = await buildTestApp()
  await seedAgentWorld(t.agents)
  seedAgent(t.agents, {
    id: 'agent-1',
    name: 'Capri',
    rank: 'legend',
    roleId: 'board.director',
    iconFace: 9,
    iconScheme: 'a',
  })
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role,
    projectIds,
  })
  for (const [id, projectId] of [
    ['a1', 'p1'],
    ['a2', 'p2'],
  ] as const) {
    await t.agents.approvals.create({
      id,
      companyId: 'acme',
      projectId,
      type: 'hire',
      requestedByAgentId: 'agent-1',
      payload,
      expiresAt: new Date('2026-11-28T12:00:00Z'),
    })
  }
  return (await seedSession(t.deps, { userId })).accessToken
}

const get = (token: string, query = '', companyId = 'acme') =>
  t.call({
    method: 'GET',
    url: `/companies/${companyId}/approvals${query}`,
    token,
  })

describe('GET /companies/:companyId/approvals', () => {
  it('Dono vê os pedidos de todos os projetos', async () => {
    const token = await ana('owner')

    const response = await get(token)

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.pendingCount).toBe(2)
    expect(body.items.map((i: { id: string }) => i.id).sort()).toEqual([
      'a1',
      'a2',
    ])
    expect(body.items[0]).toMatchObject({
      type: 'hire',
      status: 'pending',
      optional: true,
      requestedBy: { agentId: 'agent-1', name: 'Capri', rank: 'legend' },
      hire: { name: 'Kim', squadName: 'Growth', reason: 'Falta redator' },
      expiresAt: '2026-11-28T12:00:00.000Z',
      approvers: [{ userId: expect.any(String), name: 'Ana', role: 'owner' }],
    })
  })

  it('filtra por projeto', async () => {
    const token = await ana('admin')

    const response = await get(token, '?projectId=p2')

    expect(response.statusCode).toBe(200)
    expect(response.json().items.map((i: { id: string }) => i.id)).toEqual([
      'a2',
    ])
  })

  it('membro só vê os projetos dele; outro projeto → 404', async () => {
    const token = await ana('member', ['p1'])

    const mine = await get(token)
    const other = await get(token, '?projectId=p2')

    expect(mine.json().items.map((i: { id: string }) => i.id)).toEqual(['a1'])
    expect(other.statusCode).toBe(404)
    expect(other.json()).toEqual({
      code: 'not_found',
      message: 'Projeto não encontrado.',
    })
  })

  it('empresa de que a pessoa não faz parte → 404', async () => {
    const token = await ana('owner')

    expect((await get(token, '', 'beta')).statusCode).toBe(404)
  })
})
