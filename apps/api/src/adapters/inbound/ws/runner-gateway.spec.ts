import { afterEach, describe, expect, it, vi } from 'vitest'
import WebSocket from 'ws'

import type { CloudCommand, RunnerEvent } from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import type { Role } from '@capricorn/authz'

import { capriBriefFixture } from '../../../testing/agent-brief.js'
import { buildTestApp, type TestApp } from '../../../testing/app.js'
import { seedSession, seedUser } from '../../../testing/auth.js'

let t: TestApp

afterEach(async () => {
  await t.app.close()
})

interface Connection {
  readonly ws: WebSocket
  readonly received: unknown[]
  readonly closed: Promise<{ code: number; reason: string }>
  send(message: unknown): void
}

/** Conecta de verdade (o `injectWS` não passa pelos hooks globais de rate limit/CORS). */
async function connect(token?: string): Promise<Connection> {
  const address = t.app.server.listening
    ? `http://127.0.0.1:${(t.app.server.address() as { port: number }).port}`
    : await t.app.listen({ host: '127.0.0.1', port: 0 })
  const received: unknown[] = []
  const ws = new WebSocket(
    `${address.replace('http', 'ws')}/runners/connect`,
    token ? { headers: { authorization: `Bearer ${token}` } } : {},
  )
  ws.on('message', (data) => received.push(JSON.parse(String(data))))
  const closed = new Promise<{ code: number; reason: string }>((resolve) =>
    ws.on('close', (code, reason) => resolve({ code, reason: String(reason) })),
  )
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve())
    ws.once('error', reject)
  })
  return {
    ws,
    received,
    closed,
    send: (message) => ws.send(JSON.stringify(message)),
  }
}

/** Ana com sessão (desktop por padrão) e papel `role` na Acme; devolve o token. */
async function ana(
  options: { role?: Role; deviceKind?: 'desktop' | 'mobile' } = {},
) {
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role: options.role ?? 'owner',
    projectIds: [],
  })
  const { accessToken } = await seedSession(t.deps, {
    userId,
    deviceKind: options.deviceKind,
  })
  return accessToken
}

const hello = (projects: string[] = []): RunnerEvent => ({
  id: 'hello-1',
  type: 'runner.hello',
  payload: {
    type: 'runner.hello',
    runnerId: 'local',
    claudeLoggedIn: true,
    projects: projects.map((projectId) => ({
      projectId,
      path: `/code/${projectId}`,
    })),
  },
})

const started = (id: string): RunnerEvent => ({
  id,
  type: 'run.started',
  payload: { type: 'run.started', runId: 'run-1', seq: 0 },
})

const cloudAck = (id: string) => ({
  id: expect.any(String),
  type: 'ack',
  payload: { type: 'ack', id },
})

/** Conecta, manda o hello e espera o runner aparecer online. */
async function helloed(token: string, projects: string[] = []) {
  const connection = await connect(token)
  connection.send(hello(projects))
  await vi.waitFor(() => expect(runnerIds()).toHaveLength(1))
  const runnerId = runnerIds()[0]!
  await vi.waitFor(() =>
    expect(t.container.agents.runHub.isOnline(runnerId)).toBe(true),
  )
  return { ...connection, runnerId }
}

const runnerIds = () => [...t.agents.data.runners.keys()]

async function seedRun(runnerId: string) {
  await t.agents.projects.create({ id: 'p1', companyId: 'acme', name: 'Site' })
  await t.agents.projectRunners.upsertMany(runnerId, [
    { projectId: 'p1', path: '/code/p1' },
  ])
  await t.agents.runs.create({
    id: 'run-1',
    companyId: 'acme',
    projectId: 'p1',
    agentId: 'agent-1',
    chatId: 'chat-1',
  })
}

describe('GET /runners/connect', () => {
  it('rejects non-DESKTOP session with 4401', async () => {
    t = await buildTestApp()
    const token = await ana({ deviceKind: 'mobile' })
    // segura a leitura da sessão para o hello chegar antes da recusa
    const findById = t.deps.sessions.findById.bind(t.deps.sessions)
    let release = () => {}
    vi.spyOn(t.deps.sessions, 'findById').mockImplementationOnce(async (id) => {
      await new Promise<void>((resolve) => (release = resolve))
      return findById(id)
    })

    const { closed, send } = await connect(token)
    send(hello())
    await new Promise((resolve) => setTimeout(resolve, 50))
    release()

    expect(await closed).toEqual({
      code: 4401,
      reason: 'Entre pelo computador para ligar o runner.',
    })
    expect(runnerIds()).toEqual([])
  })

  it.each([
    ['sem token', undefined],
    ['com token inválido', 'lixo'],
  ])('%s fecha com 4401', async (_case, token) => {
    t = await buildTestApp()

    const { closed } = await connect(token)

    expect((await closed).code).toBe(4401)
  })

  it('falha inesperada ao autenticar fecha com 1011', async () => {
    t = await buildTestApp()
    const token = await ana()
    vi.spyOn(t.deps.sessions, 'findById').mockRejectedValueOnce(
      new Error('banco fora'),
    )

    const { closed } = await connect(token)

    expect((await closed).code).toBe(1011)
  })

  it('fecha com 4401 quando o access token vence', async () => {
    t = await buildTestApp()
    const token = await ana()
    const verify = t.deps.accessTokens.verify.bind(t.deps.accessTokens)
    vi.spyOn(t.deps.accessTokens, 'verify').mockImplementation((raw) => ({
      ...verify(raw),
      expiresAt: new Date(Date.now() + 150),
    }))

    const { runnerId, closed } = await helloed(token)

    expect(await closed).toEqual({
      code: 4401,
      reason: 'Acesso vencido. Renove a sessão.',
    })
    await vi.waitFor(() =>
      expect(t.container.agents.runHub.isOnline(runnerId)).toBe(false),
    )
  })

  it('token que já venceu fecha logo com 4401', async () => {
    t = await buildTestApp()
    const token = await ana()
    const verify = t.deps.accessTokens.verify.bind(t.deps.accessTokens)
    vi.spyOn(t.deps.accessTokens, 'verify').mockImplementation((raw) => ({
      ...verify(raw),
      expiresAt: new Date(Date.now() - 1000),
    }))

    const { closed } = await connect(token)

    expect((await closed).code).toBe(4401)
  })

  it('fechar antes do vencimento cancela o timer', async () => {
    t = await buildTestApp()
    const token = await ana()
    const verify = t.deps.accessTokens.verify.bind(t.deps.accessTokens)
    vi.spyOn(t.deps.accessTokens, 'verify').mockImplementation((raw) => ({
      ...verify(raw),
      expiresAt: new Date(Date.now() + 60_000),
    }))
    const clear = vi.spyOn(globalThis, 'clearTimeout')
    const { ws, closed } = await helloed(token)

    ws.close()

    expect((await closed).code).toBe(1005)
    await vi.waitFor(() => expect(clear).toHaveBeenCalled())
  })

  it('sessão revogada depois de conectar: o hello fecha com 4401', async () => {
    t = await buildTestApp()
    const token = await ana()
    const sessionId = token.split(':')[2]!
    const { send, closed } = await connect(token)
    await new Promise((resolve) => setTimeout(resolve, 20))
    await t.deps.sessions.revoke(sessionId, 'logout', new Date())

    send(hello())

    expect(await closed).toEqual({
      code: 4401,
      reason: 'Sessão encerrada. Entre de novo.',
    })
    expect(runnerIds()).toEqual([])
  })

  it('motivo de fechamento longo é cortado em 123 bytes sem quebrar caractere', async () => {
    t = await buildTestApp()
    vi.spyOn(t.deps.accessTokens, 'verify').mockImplementation(() => {
      throw new AuthError('invalid_token', 'ã'.repeat(100))
    })

    const { closed } = await connect('qualquer')

    const { code, reason } = await closed
    expect(code).toBe(4401)
    expect(reason).toBe('ã'.repeat(61))
  })

  it('hello moves project to this runner', async () => {
    t = await buildTestApp()
    const token = await ana()
    await t.agents.projects.create({ id: 'p1', companyId: 'acme', name: 'S' })
    await t.agents.projectRunners.upsertMany('runner-antigo', [
      { projectId: 'p1', path: '/velho' },
    ])

    const { runnerId } = await helloed(token, ['p1'])

    await vi.waitFor(async () =>
      expect(await t.agents.projectRunners.findByProject('p1')).toEqual({
        projectId: 'p1',
        runnerId,
        path: '/code/p1',
      }),
    )
    expect(t.agents.data.runners.get(runnerId)).toMatchObject({
      userId: expect.any(String),
      companyId: 'acme',
      name: 'Mac',
    })
  })

  it('hello ignores projects of companies where person is MEMBER', async () => {
    t = await buildTestApp()
    const token = await ana({ role: 'member' })
    await t.agents.projects.create({ id: 'p1', companyId: 'acme', name: 'S' })

    await helloed(token, ['p1'])

    expect(await t.agents.projectRunners.findByProject('p1')).toBeNull()
    expect(t.deps.audit.events).toContainEqual(
      expect.objectContaining({
        action: 'runner.project_ignored',
        subjectId: 'p1',
      }),
    )
  })

  it('pessoa sem empresa: fecha com 4403', async () => {
    t = await buildTestApp()
    const userId = await seedUser(t.deps, { email: 'sem@exemplo.com' })
    const { accessToken } = await seedSession(t.deps, { userId })
    const { send, closed } = await connect(accessToken)

    send(hello())

    expect(await closed).toEqual({
      code: 4403,
      reason: 'Crie ou entre numa empresa antes de ligar o computador.',
    })
  })

  it('falha inesperada no hello fecha com 1011', async () => {
    t = await buildTestApp()
    const token = await ana()
    vi.spyOn(t.agents.runners, 'upsert').mockRejectedValueOnce(
      new Error('banco fora'),
    )
    const { send, closed } = await connect(token)

    send(hello())

    expect((await closed).code).toBe(1011)
  })

  it('conexão que cai durante o hello não fica online', async () => {
    t = await buildTestApp()
    const token = await ana()
    const upsert = t.agents.runners.upsert.bind(t.agents.runners)
    const { send, ws, closed } = await connect(token)
    vi.spyOn(t.agents.runners, 'upsert').mockImplementationOnce(
      async (runner) => {
        ws.close()
        await closed
        await new Promise((resolve) => setTimeout(resolve, 50))
        return upsert(runner)
      },
    )
    const markSeen = vi.spyOn(t.agents.runners, 'markSeen')

    send(hello())

    await vi.waitFor(() => expect(markSeen).toHaveBeenCalledOnce())
    expect(t.container.agents.runHub.isOnline(runnerIds()[0]!)).toBe(false)
  })

  it('pending commands are sent after hello', async () => {
    t = await buildTestApp()
    const token = await ana()
    const first = await helloed(token)
    first.ws.close()
    await vi.waitFor(() =>
      expect(t.container.agents.runHub.isOnline(first.runnerId)).toBe(false),
    )
    const command: CloudCommand = {
      id: 'cmd-1',
      type: 'run.cancel',
      payload: { type: 'run.cancel', runId: 'run-1' },
    }
    await t.agents.cloudCommands.enqueue({
      ...command,
      runnerId: first.runnerId,
    })

    const again = await helloed(token)

    await vi.waitFor(() => expect(again.received).toEqual([command]))
  })

  it('comando enfileirado enquanto o hello registra a conexão não fica parado', async () => {
    t = await buildTestApp()
    const token = await ana()
    const hub = t.container.agents.runHub
    const attach = hub.attach.bind(hub)
    const command: CloudCommand = {
      id: 'cmd-janela',
      type: 'run.cancel',
      payload: { type: 'run.cancel', runId: 'run-1' },
    }
    // a mensagem chega logo antes do attach: o envio direto falha (runner ainda offline)
    vi.spyOn(hub, 'attach').mockImplementationOnce((runnerId, connection) => {
      void t.agents.cloudCommands.enqueue({ ...command, runnerId })
      expect(hub.send(runnerId, command)).toBe(false)
      return attach(runnerId, connection)
    })
    const { send, received } = await connect(token)

    send(hello())

    await vi.waitFor(() => expect(received).toEqual([command]))
  })

  it('novo login no mesmo computador recebe o comando que esperava o runner antigo', async () => {
    t = await buildTestApp()
    const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
    await t.deps.memberships.create({
      id: 'm-ana',
      userId,
      companyId: 'acme',
      role: 'owner',
      projectIds: [],
    })
    await t.agents.projects.create({ id: 'p1', companyId: 'acme', name: 'S' })
    const before = await seedSession(t.deps, { userId })
    const old = await connect(before.accessToken)
    old.send(hello(['p1']))
    await vi.waitFor(() => expect(runnerIds()).toHaveLength(1))
    const oldRunnerId = runnerIds()[0]!
    old.ws.close()
    await old.closed
    const command: CloudCommand = {
      id: 'cmd-offline',
      type: 'chat.message',
      payload: {
        type: 'chat.message',
        runId: 'run-1',
        projectId: 'p1',
        agentId: 'agent-1',
        chatId: 'chat-1',
        text: 'oi',
        history: [],
        agent: capriBriefFixture('agent-1'),
        permissions: {
          READ: 'allow',
          EDIT: 'allow',
          RUN_COMMAND: 'allow',
          PUSH: 'allow',
          MERGE: 'allow',
        },
      },
    }
    await t.agents.cloudCommands.enqueue({ ...command, runnerId: oldRunnerId })

    const after = await seedSession(t.deps, { userId })
    const fresh = await connect(after.accessToken)
    fresh.send(hello(['p1']))

    await vi.waitFor(() => expect(fresh.received).toEqual([command]))
    expect(runnerIds()).toHaveLength(2)
  })

  it('fechar a conexão tira o runner do ar e marca quando foi visto', async () => {
    t = await buildTestApp()
    const token = await ana()
    const { ws, runnerId } = await helloed(token)
    const markSeen = vi.spyOn(t.agents.runners, 'markSeen')

    ws.close()

    await vi.waitFor(() =>
      expect(t.container.agents.runHub.isOnline(runnerId)).toBe(false),
    )
    await vi.waitFor(() => expect(markSeen).toHaveBeenCalledOnce())
  })

  it('falha ao marcar o runner como visto só vai para o log', async () => {
    t = await buildTestApp()
    const token = await ana()
    const { ws, runnerId } = await helloed(token)
    const markSeen = vi
      .spyOn(t.agents.runners, 'markSeen')
      .mockRejectedValueOnce(new Error('banco fora'))

    ws.close()

    await vi.waitFor(() => expect(markSeen).toHaveBeenCalledOnce())
    expect(t.container.agents.runHub.isOnline(runnerId)).toBe(false)
  })

  it('o RunHub entrega comandos ao runner conectado', async () => {
    t = await buildTestApp()
    const token = await ana()
    const { received, runnerId } = await helloed(token)
    const command: CloudCommand = {
      id: 'cmd-9',
      type: 'run.cancel',
      payload: { type: 'run.cancel', runId: 'run-1' },
    }

    expect(t.container.agents.runHub.send(runnerId, command)).toBe(true)

    await vi.waitFor(() => expect(received).toEqual([command]))
  })

  it('confirma cada evento de execução, inclusive repetido, e publica uma vez', async () => {
    t = await buildTestApp()
    const token = await ana()
    const { send, received, runnerId } = await helloed(token)
    await seedRun(runnerId)
    const published: RunnerEvent[] = []
    t.container.agents.runHub.subscribe('run-1', (e) => published.push(e))

    send(started('ev-1'))
    send(started('ev-1'))

    await vi.waitFor(() =>
      expect(received).toEqual([cloudAck('ev-1'), cloudAck('ev-1')]),
    )
    expect(published).toEqual([started('ev-1')])
    expect((await t.agents.runs.findById('run-1'))?.status).toBe('running')
  })

  it('agent.profile é confirmado sempre e só grava o perfil do agente da execução', async () => {
    t = await buildTestApp()
    const token = await ana()
    const { send, received, runnerId } = await helloed(token)
    await seedRun(runnerId)
    t.agents.data.agents.set('agent-1', {
      id: 'agent-1',
      companyId: 'acme',
      name: 'Iara',
    })
    const profile = (id: string, agentId: string): RunnerEvent => ({
      id,
      type: 'agent.profile',
      payload: {
        type: 'agent.profile',
        runId: 'run-1',
        agentId,
        profile: { company: ['Vende café'], people: [], work: [] },
      },
    })

    send(profile('ev-p1', 'agent-2'))
    send(profile('ev-p2', 'agent-1'))

    await vi.waitFor(() =>
      expect(received).toEqual([cloudAck('ev-p1'), cloudAck('ev-p2')]),
    )
    expect(t.agents.data.agents.get('agent-1')?.memoryProfile).toEqual({
      company: ['Vende café'],
      people: [],
      work: [],
    })
  })

  it('agent.profile fora do schema (25 itens) é confirmado e o perfil fica como estava', async () => {
    t = await buildTestApp()
    const token = await ana()
    const { send, received, runnerId } = await helloed(token)
    await seedRun(runnerId)
    const old = { company: ['Antigo'], people: [], work: [] }
    t.agents.data.agents.set('agent-1', {
      id: 'agent-1',
      companyId: 'acme',
      name: 'Iara',
      memoryProfile: old,
    })

    send({
      id: 'ev-grande',
      type: 'agent.profile',
      payload: {
        type: 'agent.profile',
        runId: 'run-1',
        agentId: 'agent-1',
        profile: {
          company: Array.from({ length: 25 }, (_, i) => `fato ${i}`),
          people: [],
          work: [],
        },
      },
    })

    await vi.waitFor(() => expect(received).toEqual([cloudAck('ev-grande')]))
    expect(t.agents.data.agents.get('agent-1')?.memoryProfile).toEqual(old)
    expect(t.agents.data.runEvents.size).toBe(0)
  })

  it('evento de execução desconhecida é confirmado e ignorado', async () => {
    t = await buildTestApp()
    const token = await ana()
    const { send, received } = await helloed(token)

    send(started('ev-sem-execucao'))

    await vi.waitFor(() =>
      expect(received).toEqual([cloudAck('ev-sem-execucao')]),
    )
  })

  it('evento antes do hello não é confirmado (volta na reconexão)', async () => {
    t = await buildTestApp()
    const token = await ana()
    const { send, ws, received } = await connect(token)

    send(started('ev-cedo'))
    send(hello())
    await vi.waitFor(() => expect(runnerIds()).toHaveLength(1))
    send(started('ev-depois'))

    await vi.waitFor(() => expect(received).toEqual([cloudAck('ev-depois')]))
    ws.close()
  })

  it('o ack do runner confirma o comando', async () => {
    t = await buildTestApp()
    const token = await ana()
    const { send, runnerId } = await helloed(token)
    await t.agents.cloudCommands.enqueue({
      id: 'cmd-1',
      runnerId,
      type: 'run.cancel',
      payload: { type: 'run.cancel', runId: 'run-1' },
    })

    send({ id: 'a-1', type: 'ack', payload: { type: 'ack', id: 'cmd-1' } })

    await vi.waitFor(async () =>
      expect(await t.agents.cloudCommands.listPending(runnerId)).toEqual([]),
    )
  })

  it('mensagem que não é JSON ou fora do protocolo é ignorada', async () => {
    t = await buildTestApp()
    const token = await ana()
    const { ws, send, received } = await helloed(token)

    ws.send('{ quebrado')
    send({ id: 'x', type: 'run.started', payload: { type: 'outro' } })
    send(started('ev-ok'))

    // o ack do evento bom prova que a conexão seguiu viva depois das duas mensagens ruins
    await vi.waitFor(() => expect(received).toEqual([cloudAck('ev-ok')]))
  })

  it('falha ao gravar o evento fecha com 1011, sem confirmar', async () => {
    t = await buildTestApp()
    const token = await ana()
    const { send, closed, received, runnerId } = await helloed(token)
    await seedRun(runnerId)
    vi.spyOn(t.agents.runEvents, 'insertIgnoringDuplicate').mockRejectedValue(
      new Error('banco fora'),
    )

    send(started('ev-1'))

    expect((await closed).code).toBe(1011)
    expect(received).toEqual([])
  })
})
