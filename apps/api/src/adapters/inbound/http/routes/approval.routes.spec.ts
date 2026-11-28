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

  it('contratação executada traz o id do agente que entrou', async () => {
    const token = await ana('owner')
    await t.agents.approvals.transition('a1', ['pending'], {
      status: 'executed',
      decidedAt: new Date(),
      executedAt: new Date(),
      resultAgentId: 'agent-9',
    })

    const response = await get(token, '?projectId=p1')

    expect(response.statusCode).toBe(200)
    expect(response.json().items[0]).toMatchObject({
      status: 'executed',
      hiredAgentId: 'agent-9',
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

/** Pedido de permissão pendente em `p1` (push), que vence em 1 h. */
const permissionDue = (id: string) =>
  t.agents.approvals.create({
    id,
    companyId: 'acme',
    projectId: 'p1',
    type: 'permission',
    requestedByAgentId: 'agent-1',
    runId: 'run-1',
    payload: {
      requestKey: '6f1c2a4e-8d3b-4c5a-9e7f-1a2b3c4d5e6f',
      action: 'PUSH',
      toolName: 'Bash',
      command: 'git push',
      path: null,
      runId: 'run-1',
    },
    optional: false,
    createdAt: new Date(Date.now() - 3_600_000),
    expiresAt: new Date(Date.now() + 3_600_000),
  })

/** Pedido `due` em `p1` que vence em `expiresInMs` (relógio real do app). */
const due = (id: string, expiresInMs: number) =>
  t.agents.approvals.create({
    id,
    companyId: 'acme',
    projectId: 'p1',
    type: 'hire',
    requestedByAgentId: 'agent-1',
    payload,
    createdAt: new Date(Date.now() - 3_600_000),
    expiresAt: new Date(Date.now() + expiresInMs),
  })

const post = (
  token: string,
  id: string,
  action: 'approve' | 'reject' | 'undo',
  payload?: object,
) =>
  t.call({
    method: 'POST',
    url: `/companies/acme/approvals/${id}/${action}`,
    token,
    payload,
  })

describe('POST /companies/:companyId/approvals/:approvalId/(approve|reject|undo)', () => {
  it('aprova e desfaz: devolve o pedido atualizado', async () => {
    const token = await ana('owner')
    await due('a3', 3_600_000)

    const approved = await post(token, 'a3', 'approve')

    expect(approved.statusCode).toBe(200)
    expect(approved.json().approval).toMatchObject({
      id: 'a3',
      status: 'approved',
      decidedBy: { userId: expect.any(String) },
      decidedAt: expect.any(String),
      undoUntil: expect.any(String),
    })

    const undone = await post(token, 'a3', 'undo')

    expect(undone.statusCode).toBe(200)
    expect(undone.json().approval).toMatchObject({
      id: 'a3',
      status: 'pending',
    })
    expect(undone.json().approval).not.toHaveProperty('decidedBy')
  })

  it('recusa com motivo (aparado); motivo acima de 500 caracteres → 422', async () => {
    const token = await ana('admin')
    await due('a3', 3_600_000)

    const long = await post(token, 'a3', 'reject', { reason: 'x'.repeat(501) })
    expect(long.statusCode).toBe(422)
    expect(long.json().code).toBe('invalid_request')

    const rejected = await post(token, 'a3', 'reject', {
      reason: '  Agora não ',
    })
    expect(rejected.statusCode).toBe(200)
    expect(rejected.json().approval).toMatchObject({
      status: 'rejected',
      rejectReason: 'Agora não',
    })
  })

  it('recusa sem corpo ou com motivo em branco', async () => {
    const token = await ana('owner')
    await due('a3', 3_600_000)
    await due('a4', 3_600_000)

    const rejected = await post(token, 'a3', 'reject')
    const blank = await post(token, 'a4', 'reject', { reason: '   ' })

    for (const response of [rejected, blank]) {
      expect(response.statusCode).toBe(200)
      expect(response.json().approval.status).toBe('rejected')
      expect(response.json().approval).not.toHaveProperty('rejectReason')
    }
  })

  it('já decidido → 409; desfazer fora da janela → 409; expirado → 410', async () => {
    const token = await ana('owner')
    await due('a3', 3_600_000)
    await due('a-old', -1_000)
    await post(token, 'a3', 'approve')

    const again = await post(token, 'a3', 'reject')
    expect(again.statusCode).toBe(409)
    expect(again.json()).toEqual({
      code: 'approval_already_decided',
      message: 'Outra pessoa já decidiu este pedido.',
    })

    const undoPending = await post(token, 'a1', 'undo')
    expect(undoPending.statusCode).toBe(409)
    expect(undoPending.json()).toEqual({
      code: 'approval_undo_closed',
      message: 'Não dá mais para desfazer.',
    })

    const expired = await post(token, 'a-old', 'approve')
    expect(expired.statusCode).toBe(410)
    expect(expired.json()).toEqual({
      code: 'approval_expired',
      message: 'Este pedido expirou.',
    })
  })

  it('membro de outro projeto → 404', async () => {
    const token = await ana('member', ['p2'])
    await due('a3', 3_600_000)

    const response = await post(token, 'a3', 'approve')

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({
      code: 'not_found',
      message: 'Pedido não encontrado.',
    })
  })

  it('Dono aprova permissão com always: o item volta marcado e com canAlways', async () => {
    const token = await ana('owner')
    await permissionDue('a-perm')

    const listed = await get(token, '?projectId=p1')
    expect(
      listed.json().items.find((i: { id: string }) => i.id === 'a-perm'),
    ).toMatchObject({
      type: 'permission',
      permission: { action: 'PUSH', command: 'git push', always: false },
      canAlways: true,
    })

    const approved = await post(token, 'a-perm', 'approve', { always: true })

    expect(approved.statusCode).toBe(200)
    expect(approved.json().approval).toMatchObject({
      status: 'approved',
      permission: { always: true },
      canAlways: true,
    })
  })

  it('Membro com always → 403 forbidden e o pedido continua pendente', async () => {
    const token = await ana('member', ['p1'])
    await permissionDue('a-perm')

    const response = await post(token, 'a-perm', 'approve', { always: true })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toEqual({
      code: 'forbidden',
      message: 'Só Dono ou Admin marca Sempre para.',
    })
    expect((await t.agents.approvals.findById('a-perm'))?.status).toBe(
      'pending',
    )
  })

  it('always em contratação → 422 always_not_allowed', async () => {
    const token = await ana('owner')

    const response = await post(token, 'a1', 'approve', { always: true })

    expect(response.statusCode).toBe(422)
    expect(response.json()).toEqual({
      code: 'always_not_allowed',
      message: 'Este pedido não aceita Sempre para.',
    })
  })
})
