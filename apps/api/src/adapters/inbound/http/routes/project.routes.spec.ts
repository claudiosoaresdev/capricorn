import { afterEach, describe, expect, it } from 'vitest'

import {
  type CloudCommand,
  DEFAULT_PROJECT_PERMISSIONS,
} from '@capricorn/agents'
import type { Role } from '@capricorn/authz'

import { buildTestApp, type TestApp } from '../../../../testing/app.js'
import { seedSession, seedUser } from '../../../../testing/auth.js'

let t: TestApp
let sent: CloudCommand[]

afterEach(async () => {
  await t.app.close()
})

/** Ana na Acme com `role`, membro de `projectIds`, e o runner dela (ligado se `online`). */
async function personWith(
  role: Role,
  { online = false, projectIds = [] as string[] } = {},
): Promise<string> {
  t = await buildTestApp()
  sent = []
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role,
    projectIds,
  })
  await t.agents.runners.upsert({
    id: 'runner-1',
    companyId: 'acme',
    userId,
    sessionId: 'session-runner',
    name: 'Mac da Ana',
    lastSeenAt: new Date('2026-11-27T10:00:00Z'),
    connectedAt: new Date('2026-11-27T10:00:00Z'),
  })
  if (online) {
    t.container.agents.runHub.attach('runner-1', {
      send: (command) => sent.push(command),
    })
  }
  return (await seedSession(t.deps, { userId })).accessToken
}

const create = (token: string, payload: object, companyId = 'acme') =>
  t.call({
    method: 'POST',
    url: `/companies/${companyId}/projects`,
    token,
    payload,
  })

const list = (token: string) =>
  t.call({ method: 'GET', url: '/companies/acme/projects', token })

describe('POST /companies/:companyId/projects', () => {
  it.each(['owner', 'admin'] as const)(
    '%s cria o projeto sem pasta (CLI) e entra como membro dele',
    async (role) => {
      const token = await personWith(role)

      const response = await create(token, { name: '  Site  ' })

      expect(response.statusCode).toBe(201)
      const body = response.json<{ id: string; name: string }>()
      expect(body).toEqual({
        id: expect.any(String),
        name: 'Site',
        linkRequestId: null,
      })
      expect(t.agents.data.projects.get(body.id)).toMatchObject({
        companyId: 'acme',
        name: 'Site',
      })
      expect(t.agents.data.projectMembers).toEqual([
        { projectId: body.id, membershipId: 'm-ana' },
      ])
    },
  )

  it('abre a pasta com as permissões padrão quando só vem o caminho', async () => {
    const token = await personWith('owner', { online: true })

    const response = await create(token, { name: 'Site', path: '/code/site' })

    expect(response.statusCode).toBe(201)
    const body = response.json<{ id: string; linkRequestId: string }>()
    expect(body).toEqual({
      id: expect.any(String),
      name: 'Site',
      linkRequestId: expect.any(String),
    })
    expect(t.agents.data.projectRunners.get(body.id)).toEqual({
      projectId: body.id,
      runnerId: 'runner-1',
      path: '/code/site',
    })
    expect(t.agents.data.rankRestrictions.get(body.id)).toContainEqual({
      rank: 'OPERATOR',
      allowedActions: ['READ', 'EDIT'],
      deniedActions: ['PUSH'],
      approvalActions: ['RUN_COMMAND'],
    })
    expect(sent).toEqual([
      expect.objectContaining({ id: body.linkRequestId, type: 'project.link' }),
    ])
    expect(t.deps.audit.events).toContainEqual(
      expect.objectContaining({
        action: 'project.opened',
        subjectId: body.id,
      }),
    )
  })

  it('abre a pasta com a matriz escolhida', async () => {
    const token = await personWith('admin', { online: true })
    const permissions = {
      ...DEFAULT_PROJECT_PERMISSIONS,
      RECRUIT: { READ: 'ask', EDIT: 'deny', RUN_COMMAND: 'deny', PUSH: 'deny' },
    }

    const response = await create(token, {
      name: 'Site',
      path: '/code/site',
      permissions,
    })

    expect(response.statusCode).toBe(201)
    const { id } = response.json<{ id: string }>()
    expect(t.agents.data.rankRestrictions.get(id)).toContainEqual({
      rank: 'RECRUIT',
      allowedActions: [],
      deniedActions: ['EDIT', 'RUN_COMMAND', 'PUSH'],
      approvalActions: ['READ'],
    })
  })

  it('pasta já aberta neste runner → 409 project_exists com o projectId', async () => {
    const token = await personWith('owner', { online: true })
    const first = await create(token, { name: 'Loja', path: '/code/site' })
    const { id } = first.json<{ id: string }>()

    const response = await create(token, { name: 'Site', path: '/code/site' })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual({
      code: 'project_exists',
      message: 'Loja já está aberto. Ir para o projeto?',
      projectId: id,
    })
    expect(t.agents.data.projects.size).toBe(1)
  })

  it('sem runner ligado → 409 runner_offline e nada gravado', async () => {
    const token = await personWith('owner')

    const response = await create(token, { name: 'Site', path: '/code/site' })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual({
      code: 'runner_offline',
      message: 'Ligue o runner neste computador para abrir uma pasta.',
    })
    expect(t.agents.data.projects.size).toBe(0)
  })

  it('permissões sem caminho → 422', async () => {
    const token = await personWith('owner', { online: true })

    const response = await create(token, {
      name: 'Site',
      permissions: DEFAULT_PROJECT_PERMISSIONS,
    })

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({
      code: 'invalid_request',
      issues: [{ path: 'path', message: 'Informe o caminho da pasta.' }],
    })
    expect(t.agents.data.projects.size).toBe(0)
  })

  it.each([
    ['caminho vazio', { path: '' }],
    ['caminho longo demais', { path: `/${'a'.repeat(1024)}` }],
    [
      'nível desconhecido na matriz',
      {
        path: '/code/site',
        permissions: {
          ...DEFAULT_PROJECT_PERMISSIONS,
          ELITE: {
            READ: 'talvez',
            EDIT: 'allow',
            RUN_COMMAND: 'allow',
            PUSH: 'allow',
          },
        },
      },
    ],
  ])('%s → 422', async (_label, extra) => {
    const token = await personWith('owner', { online: true })

    const response = await create(token, { name: 'Site', ...extra })

    expect(response.statusCode).toBe(422)
    expect(t.agents.data.projects.size).toBe(0)
  })

  it('POST /projects requires create Project (MEMBER gets 403)', async () => {
    const token = await personWith('member', { online: true })

    const response = await create(token, { name: 'Site', path: '/code/site' })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toEqual({
      code: 'forbidden',
      message: 'Só Dono ou Admin cria projetos.',
    })
    expect(t.agents.data.projects.size).toBe(0)
  })

  it('empresa de que a pessoa não faz parte → 404', async () => {
    const token = await personWith('owner')

    const response = await create(token, { name: 'Site' }, 'outra')

    expect(response.statusCode).toBe(404)
  })

  it('nome vazio → 422', async () => {
    const token = await personWith('owner')

    const response = await create(token, { name: '   ' })

    expect(response.statusCode).toBe(422)
  })
})

describe('GET /companies/:companyId/projects', () => {
  it('Dono vê todos, com caminho e situação', async () => {
    const token = await personWith('owner', { online: true })
    await t.agents.projects.create({
      id: 'p-cli',
      companyId: 'acme',
      name: 'Api',
    })
    const opened = await create(token, { name: 'Site', path: '/code/site' })
    const { id } = opened.json<{ id: string }>()

    const response = await list(token)

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      projects: [
        {
          id: 'p-cli',
          name: 'Api',
          path: null,
          situation: { kind: 'no_computer' },
        },
        {
          id,
          name: 'Site',
          path: '/code/site',
          situation: { kind: 'up_to_date' },
        },
      ],
    })
  })

  it('Membro só vê os projetos dele; runner desligado → parado desde', async () => {
    const token = await personWith('member', { projectIds: ['p-1'] })
    await t.agents.projects.create({
      id: 'p-1',
      companyId: 'acme',
      name: 'Site',
    })
    await t.agents.projects.create({
      id: 'p-2',
      companyId: 'acme',
      name: 'Loja',
    })
    await t.agents.projectRunners.upsertMany('runner-1', [
      { projectId: 'p-1', path: '/code/site' },
    ])

    const response = await list(token)

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      projects: [
        {
          id: 'p-1',
          name: 'Site',
          path: '/code/site',
          situation: { kind: 'stopped', since: '2026-11-27T10:00:00.000Z' },
        },
      ],
    })
  })
})
