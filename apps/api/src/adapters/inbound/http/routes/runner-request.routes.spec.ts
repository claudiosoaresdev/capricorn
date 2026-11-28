import { afterEach, describe, expect, it } from 'vitest'

import type { CloudCommand } from '@capricorn/agents'
import type { Role } from '@capricorn/authz'

import { buildTestApp, type TestApp } from '../../../../testing/app.js'
import { seedSession, seedUser } from '../../../../testing/auth.js'

let t: TestApp
let sent: CloudCommand[]

afterEach(async () => {
  await t.app.close()
})

/** Ana na Acme com `role` e o runner `runner-1` dela (ligado se `online`); devolve o token. */
async function ana(role: Role, { online = true } = {}) {
  t = await buildTestApp()
  sent = []
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role,
    projectIds: [],
  })
  await t.agents.runners.upsert({
    id: 'runner-1',
    companyId: 'acme',
    userId,
    sessionId: 'session-runner',
    name: 'Mac da Ana',
    lastSeenAt: new Date(),
    connectedAt: new Date(),
  })
  if (online) {
    t.container.agents.runHub.attach('runner-1', {
      send: (command) => sent.push(command),
    })
  }
  return (await seedSession(t.deps, { userId })).accessToken
}

const OFFLINE = {
  code: 'runner_offline',
  message: 'Ligue o runner neste computador para abrir uma pasta.',
}

const myRunner = (token: string) =>
  t.call({ method: 'GET', url: '/companies/acme/runner', token })

const createRequest = (token: string, payload: object) =>
  t.call({
    method: 'POST',
    url: '/companies/acme/runner/requests',
    token,
    payload,
  })

const getRequest = (token: string, id: string) =>
  t.call({
    method: 'GET',
    url: `/companies/acme/runner/requests/${id}`,
    token,
  })

describe('GET /companies/:companyId/runner', () => {
  it('o runner ligado da pessoa', async () => {
    const token = await ana('owner')

    const response = await myRunner(token)

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      runner: { id: 'runner-1', name: 'Mac da Ana', online: true },
    })
  })

  it('sem runner ligado → runner null', async () => {
    const token = await ana('admin', { online: false })

    expect((await myRunner(token)).json()).toEqual({ runner: null })
  })

  it('Membro → 403', async () => {
    const token = await ana('member')

    expect((await myRunner(token)).statusCode).toBe(403)
  })
})

describe('POST /companies/:companyId/runner/requests', () => {
  it('pick → 202 com o id; o runner recebe folder.pick', async () => {
    const token = await ana('owner')

    const response = await createRequest(token, { kind: 'pick' })

    expect(response.statusCode).toBe(202)
    const { id } = response.json<{ id: string }>()
    expect(t.agents.data.runnerRequests.get(id)).toMatchObject({
      kind: 'pick',
      status: 'pending',
    })
    expect(sent).toEqual([
      {
        id,
        type: 'folder.pick',
        payload: { type: 'folder.pick', requestId: id },
      },
    ])
  })

  it('inspect manda o caminho', async () => {
    const token = await ana('admin')

    const response = await createRequest(token, {
      kind: 'inspect',
      path: '/code/site',
    })

    expect(response.statusCode).toBe(202)
    expect(sent[0]?.payload).toMatchObject({
      type: 'folder.inspect',
      path: '/code/site',
    })
  })

  it('sem runner ligado → 409 runner_offline, nenhum pedido', async () => {
    const token = await ana('owner', { online: false })

    const response = await createRequest(token, { kind: 'pick' })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual(OFFLINE)
    expect(t.agents.data.runnerRequests.size).toBe(0)
  })

  it('Membro → 403', async () => {
    const token = await ana('member')

    const response = await createRequest(token, { kind: 'pick' })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toEqual({
      code: 'forbidden',
      message: 'Só Dono ou Admin abre projetos.',
    })
  })

  it.each([
    ['inspect sem caminho', { kind: 'inspect' }],
    ['caminho vazio', { kind: 'inspect', path: '' }],
    ['caminho longo demais', { kind: 'inspect', path: `/${'a'.repeat(1024)}` }],
    ['tipo desconhecido', { kind: 'link' }],
  ])('%s → 422', async (_label, payload) => {
    const token = await ana('owner')

    expect((await createRequest(token, payload)).statusCode).toBe(422)
  })
})

describe('GET /companies/:companyId/runner/requests/:requestId', () => {
  it('o pedido da pessoa, com o resultado quando o runner responde', async () => {
    const token = await ana('owner')
    const { id } = (await createRequest(token, { kind: 'pick' })).json()

    expect((await getRequest(token, id)).json()).toEqual({
      id,
      kind: 'pick',
      status: 'pending',
      result: null,
      error: null,
    })

    await t.container.agents.recordRunnerEvent.execute('runner-1', {
      id: 'reply-1',
      type: 'runner.reply',
      payload: {
        type: 'runner.reply',
        requestId: id,
        ok: true,
        data: { path: '/code/site' },
      },
    })

    const response = await getRequest(token, id)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      status: 'done',
      result: { path: '/code/site' },
    })
  })

  it('falha do runner sai com código e mensagem', async () => {
    const token = await ana('owner')
    const { id } = (await createRequest(token, { kind: 'pick' })).json()
    await t.container.agents.recordRunnerEvent.execute('runner-1', {
      id: 'reply-1',
      type: 'runner.reply',
      payload: {
        type: 'runner.reply',
        requestId: id,
        ok: false,
        code: 'folder_not_found',
        message: 'Pasta não encontrada.',
      },
    })

    expect((await getRequest(token, id)).json()).toMatchObject({
      status: 'failed',
      error: { code: 'folder_not_found', message: 'Pasta não encontrada.' },
    })
  })

  it('pedido de outra pessoa → 404', async () => {
    const token = await ana('owner')
    await t.agents.runnerRequests.create({
      id: 'req-bia',
      runnerId: 'runner-bia',
      userId: 'user-bia',
      companyId: 'acme',
      kind: 'pick',
      payload: {},
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    })

    const response = await getRequest(token, 'req-bia')

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({
      code: 'not_found',
      message: 'Pedido não encontrado.',
    })
  })
})
