import { afterEach, describe, expect, it } from 'vitest'

import type { Role } from '@capricorn/authz'

import { seedAgentWorld } from '../../../../testing/agent-world.js'
import { buildTestApp, type TestApp } from '../../../../testing/app.js'
import { seedSession, seedUser } from '../../../../testing/auth.js'
import { seedAgent } from '../../../../testing/hiring-world.js'

let t: TestApp

afterEach(async () => {
  await t.app.close()
})

/** Ana na Acme com `role`; `p1` com a política do Operador (rodar `!`, push `—`) e duas exceções. */
async function ana(role: Role, projectIds: string[] = []) {
  t = await buildTestApp()
  await seedAgentWorld(t.agents)
  t.agents.data.rankRestrictions.set('p1', [
    {
      rank: 'OPERATOR',
      allowedActions: ['READ', 'EDIT'],
      deniedActions: ['PUSH'],
      approvalActions: ['RUN_COMMAND'],
    },
  ])
  seedAgent(t.agents, { id: 'agent-1', name: 'Capri', rank: 'operator' })
  seedAgent(t.agents, { id: 'agent-2', name: 'Iara', rank: 'legend' })
  t.agents.data.userNames.set('u-bruno', 'Bruno')
  await t.agents.permissionExceptions.create({
    id: 'e1',
    agentId: 'agent-1',
    projectId: 'p1',
    action: 'RUN_COMMAND',
    grantedById: 'u-bruno',
    grantedAtRank: 'OPERATOR',
    createdAt: new Date('2026-11-20T10:00:00Z'),
  })
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role,
    projectIds,
  })
  return (await seedSession(t.deps, { userId })).accessToken
}

const permissionsUrl = (projectId = 'p1', companyId = 'acme') =>
  `/companies/${companyId}/projects/${projectId}/permissions`

const get = (token: string, projectId = 'p1', companyId = 'acme') =>
  t.call({ method: 'GET', url: permissionsUrl(projectId, companyId), token })

const revoke = (token: string, exceptionId = 'e1', projectId = 'p1') =>
  t.call({
    method: 'POST',
    url: `${permissionsUrl(projectId)}/exceptions/${exceptionId}/revoke`,
    token,
  })

describe('GET /companies/:companyId/projects/:projectId/permissions', () => {
  it('traz a matriz com o padrão do rank e a política do projeto, sem exceções', async () => {
    const token = await ana('owner')

    const response = await get(token)

    expect(response.statusCode).toBe(200)
    const { matrix } = response.json()
    expect(matrix.OPERATOR).toEqual({
      READ: 'allow',
      EDIT: 'allow',
      RUN_COMMAND: 'ask',
      PUSH: 'deny',
      MERGE: 'ask',
      PLAN: 'ask',
      HIRE: 'ask',
    })
    expect(Object.keys(matrix)).toEqual([
      'RECRUIT',
      'OPERATOR',
      'SPECIALIST',
      'ELITE',
      'LEGEND',
    ])
    // sem a linha do rank no projeto, vale só o padrão
    expect(matrix.LEGEND).toMatchObject({ PUSH: 'allow', MERGE: 'allow' })
    expect(matrix.LEGEND.HIRE).toBe('ask')
  })

  it('lista as exceções ativas, com o nome do agente e de quem concedeu', async () => {
    const token = await ana('admin')

    const response = await get(token)

    expect(response.json()).toMatchObject({
      exceptions: [
        {
          id: 'e1',
          agentId: 'agent-1',
          agentName: 'Capri',
          agentRank: 'OPERATOR',
          action: 'RUN_COMMAND',
          grantedByName: 'Bruno',
          createdAt: '2026-11-20T10:00:00.000Z',
          revokedAt: null,
          reason: null,
        },
      ],
      fallen: [],
    })
  })

  it('exceção concedida num rank acima do de hoje aparece em fallen (rank_dropped)', async () => {
    const token = await ana('owner')
    await t.agents.permissionExceptions.create({
      id: 'e2',
      agentId: 'agent-1',
      projectId: 'p1',
      action: 'PUSH',
      grantedById: 'u-bruno',
      grantedAtRank: 'ELITE',
    })

    const body = (await get(token)).json()

    expect(body.exceptions.map((e: { id: string }) => e.id)).toEqual(['e1'])
    expect(body.fallen).toMatchObject([
      {
        id: 'e2',
        agentRank: 'OPERATOR',
        revokedAt: null,
        reason: 'rank_dropped',
      },
    ])
  })

  it('revogadas nos últimos 7 dias aparecem em fallen; as mais antigas, não', async () => {
    const token = await ana('owner')
    await t.agents.permissionExceptions.create({
      id: 'e-old',
      agentId: 'agent-1',
      projectId: 'p1',
      action: 'EDIT',
      grantedById: 'u-bruno',
      grantedAtRank: 'OPERATOR',
    })
    await t.agents.permissionExceptions.create({
      id: 'e-drop',
      agentId: 'agent-1',
      projectId: 'p1',
      action: 'MERGE',
      grantedById: 'u-bruno',
      grantedAtRank: 'OPERATOR',
    })
    const now = new Date()
    await t.agents.permissionExceptions.revoke(
      'e1',
      'p1',
      'u-bruno',
      'manual',
      now,
    )
    await t.agents.permissionExceptions.revoke(
      'e-old',
      'p1',
      'u-bruno',
      'manual',
      new Date(now.getTime() - 8 * 86_400_000),
    )
    await t.agents.permissionExceptions.revoke(
      'e-drop',
      'p1',
      'u-bruno',
      'manual',
      now,
    )
    t.agents.data.permissionExceptions.find(
      (e) => e.id === 'e-drop',
    )!.revokedReason = 'rank_dropped'

    const body = (await get(token)).json()

    expect(body.exceptions).toEqual([])
    expect(
      body.fallen
        .map((e: { id: string; reason: string }) => [e.id, e.reason])
        .sort(),
    ).toEqual([
      ['e-drop', 'rank_dropped'],
      ['e1', 'manual'],
    ])
    expect(body.fallen[0].revokedAt).toEqual(expect.any(String))
  })

  it('membro do projeto vê', async () => {
    const token = await ana('member', ['p1'])

    expect((await get(token)).statusCode).toBe(200)
  })

  it('membro de fora do projeto → 404', async () => {
    const token = await ana('member', ['p2'])

    const response = await get(token)

    expect(response.statusCode).toBe(404)
    expect(response.json().code).toBe('not_found')
  })

  it('projeto inexistente ou de outra empresa → 404, até para o Dono', async () => {
    const token = await ana('owner')

    expect((await get(token, 'nope')).statusCode).toBe(404)
    expect((await get(token, 'p-beta')).statusCode).toBe(404)
  })
})

describe('POST …/permissions/exceptions/:exceptionId/revoke', () => {
  it('Membro revoga → 403', async () => {
    const token = await ana('member', ['p1'])

    const response = await revoke(token)

    expect(response.statusCode).toBe(403)
    expect(response.json().code).toBe('forbidden')
  })

  it('Admin revoga → 204, some de exceptions, aparece em fallen e é auditada', async () => {
    const token = await ana('admin')

    const response = await revoke(token)

    expect(response.statusCode).toBe(204)
    const body = (await get(token)).json()
    expect(body.exceptions).toEqual([])
    expect(body.fallen).toMatchObject([
      { id: 'e1', reason: 'manual', revokedAt: expect.any(String) },
    ])
    expect(t.deps.audit.events).toContainEqual(
      expect.objectContaining({
        companyId: 'acme',
        action: 'permission.exception_revoked',
        subjectType: 'PermissionException',
        subjectId: 'e1',
        outcome: 'success',
        metadata: {
          projectId: 'p1',
          agentId: 'agent-1',
          action: 'RUN_COMMAND',
        },
      }),
    )
  })

  it('segunda vez → 409 exception_already_revoked', async () => {
    const token = await ana('owner')
    await revoke(token)

    const response = await revoke(token)

    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual({
      code: 'exception_already_revoked',
      message: 'Esta exceção já foi revogada.',
    })
  })

  it('exceção inexistente ou de outro projeto → 404', async () => {
    const token = await ana('owner')

    expect((await revoke(token, 'nope')).statusCode).toBe(404)
    expect((await revoke(token, 'e1', 'p2')).statusCode).toBe(404)
    expect((await revoke(token, 'e1', 'p-beta')).statusCode).toBe(404)
  })
})
