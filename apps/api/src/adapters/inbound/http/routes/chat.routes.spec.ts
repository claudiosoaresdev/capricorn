import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CloudCommand, RunEvent } from '@capricorn/agents'
import type { Role } from '@capricorn/authz'

import { seedAgentWorld } from '../../../../testing/agent-world.js'
import { buildTestApp, type TestApp } from '../../../../testing/app.js'
import { seedSession, seedUser } from '../../../../testing/auth.js'

let t: TestApp

afterEach(async () => {
  await t.app.close()
})

const WEB = 'http://localhost:3000'
const CHAT = '/companies/acme/projects/p1/agents/agent-1'

/** Ana na Acme com `role` (membro: só os projetos de `projectIds`); devolve o token. */
async function ana(
  role: Role = 'owner',
  projectIds: string[] = [],
  options: Parameters<typeof buildTestApp>[1] = {},
) {
  t = await buildTestApp({}, options)
  await seedAgentWorld(t.agents)
  const userId = await seedUser(t.deps, { email: 'ana@exemplo.com' })
  await t.deps.memberships.create({
    id: 'm-ana',
    userId,
    companyId: 'acme',
    role,
    projectIds,
  })
  const { accessToken } = await seedSession(t.deps, { userId })
  return { token: accessToken, userId }
}

const send = (token: string, text: unknown, base = CHAT) =>
  t.call({ method: 'POST', url: `${base}/messages`, token, payload: { text } })

/** Uma execução `running` no chat de Ana (mandando uma mensagem pela própria API). */
async function runningRun(token: string): Promise<string> {
  const { runId } = (await send(token, 'oi')).json<{ runId: string }>()
  await t.agents.runs.update(runId, { status: 'running' })
  return runId
}

const delta = (runId: string, seq: number, text: string): RunEvent => ({
  id: `ev-${seq}`,
  type: 'run.delta',
  payload: { type: 'run.delta', runId, seq, text },
})

const finished = (runId: string, seq: number): RunEvent => ({
  id: `ev-${seq}`,
  type: 'run.finished',
  payload: {
    type: 'run.finished',
    runId,
    seq,
    status: 'completed',
    text: 'Usa Next.',
    costUsd: 0.1,
    inputTokens: 10,
    outputTokens: 5,
  },
})

const store = (event: RunEvent) =>
  t.agents.runEvents.insertIgnoringDuplicate({
    id: event.id,
    runId: event.payload.runId,
    seq: event.payload.seq,
    type: event.type,
    payload: event.payload,
  })

const sse = (event: RunEvent) =>
  `event: ${event.type}\nid: ${event.payload.seq}\ndata: ${JSON.stringify(event.payload)}\n\n`

describe('POST …/agents/:agentId/messages', () => {
  it('offline runner: message queued, 202 with runner offline', async () => {
    const { token, userId } = await ana()

    const response = await send(token, '  Qual framework o site usa?  ')

    expect(response.statusCode).toBe(202)
    const body = response.json<{ messageId: string; runId: string }>()
    expect(body).toEqual({
      messageId: expect.any(String),
      runId: expect.any(String),
      runner: 'offline',
    })
    expect(t.agents.data.messages).toEqual([
      expect.objectContaining({
        id: body.messageId,
        role: 'person',
        text: 'Qual framework o site usa?',
        status: 'queued',
        runId: body.runId,
      }),
    ])
    expect(t.agents.data.runs.get(body.runId)?.status).toBe('queued')
    const [chat] = [...t.agents.data.chats.values()]
    expect(chat?.userId).toBe(userId)
    expect(await t.agents.cloudCommands.listPending('runner-1')).toHaveLength(1)
  })

  it('online runner gets the chat.message right away (202 online)', async () => {
    const { token } = await ana()
    const sent: CloudCommand[] = []
    t.container.agents.runHub.attach('runner-1', {
      send: (command) => sent.push(command),
    })

    const response = await send(token, 'oi')

    expect(response.statusCode).toBe(202)
    expect(response.json()).toMatchObject({ runner: 'online' })
    expect(sent).toEqual([
      expect.objectContaining({
        type: 'chat.message',
        payload: expect.objectContaining({ text: 'oi', history: [] }),
      }),
    ])
  })

  it('project without runner returns 409 with pt-BR message', async () => {
    const { token } = await ana()

    const response = await send(
      token,
      'oi',
      '/companies/acme/projects/p2/agents/agent-1',
    )

    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual({
      code: 'project_without_runner',
      message: 'Abra este projeto no Capricorn de um computador.',
    })
    expect(t.agents.data.chats.size).toBe(0)
    expect(t.agents.data.messages).toEqual([])
    expect(t.agents.data.runs.size).toBe(0)
  })

  it.each([
    ['vazio', '   '],
    ['longo demais', 'a'.repeat(8001)],
    ['sem texto', undefined],
  ])('texto %s → 422', async (_name, text) => {
    const { token } = await ana()

    const response = await send(token, text)

    expect(response.statusCode).toBe(422)
    expect(response.json()).toMatchObject({ code: 'invalid_request' })
  })

  it('8000 caracteres passam', async () => {
    const { token } = await ana()

    expect((await send(token, 'a'.repeat(8000))).statusCode).toBe(202)
  })
})

describe('GET …/agents/:agentId/messages', () => {
  it('lists the latest messages oldest first, with the runner state', async () => {
    const { token } = await ana()
    const first = (await send(token, 'primeira')).json<{ runId: string }>()
    await send(token, 'segunda')

    const response = await t.call({
      method: 'GET',
      url: `${CHAT}/messages?limit=1`,
      token,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      messages: [
        {
          id: expect.any(String),
          role: 'person',
          text: 'segunda',
          status: 'queued',
          runId: expect.not.stringMatching(first.runId),
          createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
        },
      ],
      runner: { online: false, stoppedAgents: 2 },
    })
  })

  it('agent message without run has no runId; default limit is 50', async () => {
    const { token, userId } = await ana()
    const chat = await t.agents.chats.findOrCreate({
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      userId,
    })
    for (let i = 0; i < 55; i++) {
      await t.agents.chatMessages.create({
        chatId: chat.id,
        role: 'agent',
        text: `m${i}`,
        status: 'done',
      })
    }
    t.container.agents.runHub.attach('runner-1', { send: () => undefined })

    const response = await t.call({
      method: 'GET',
      url: `${CHAT}/messages`,
      token,
    })

    const body = response.json<{
      messages: Record<string, unknown>[]
      runner: unknown
    }>()
    expect(body.messages).toHaveLength(50)
    expect(body.messages[0]).not.toHaveProperty('runId')
    expect(body.messages[0]?.text).toBe('m5')
    expect(body.runner).toEqual({ online: true, stoppedAgents: 0 })
  })

  it('project without runner: runner null', async () => {
    const { token } = await ana()

    const response = await t.call({
      method: 'GET',
      url: '/companies/acme/projects/p2/agents/agent-1/messages',
      token,
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ messages: [], runner: null })
  })

  it('no chat yet: empty list', async () => {
    const { token } = await ana()

    const response = await t.call({
      method: 'GET',
      url: `${CHAT}/messages`,
      token,
    })

    expect(response.json()).toEqual({
      messages: [],
      runner: { online: false, stoppedAgents: 2 },
    })
    expect(t.agents.data.chats.size).toBe(0)
  })

  it.each(['0', '101', 'abc'])('limit=%s → 422', async (limit) => {
    const { token } = await ana()

    const response = await t.call({
      method: 'GET',
      url: `${CHAT}/messages?limit=${limit}`,
      token,
    })

    expect(response.statusCode).toBe(422)
  })
})

describe('access', () => {
  const routes = (runId: string) =>
    [
      { method: 'POST', url: `${CHAT}/messages`, payload: { text: 'oi' } },
      { method: 'GET', url: `${CHAT}/messages` },
      { method: 'GET', url: `${CHAT}/runs/${runId}/events` },
      { method: 'POST', url: `${CHAT}/runs/${runId}/cancel` },
    ] as const

  it('member outside project gets 404 (same as a project that does not exist)', async () => {
    const { token } = await ana('member', ['p2'])
    const runId = 'run-x'

    for (const route of routes(runId)) {
      const response = await t.call({ ...route, token })
      expect(response.statusCode, `${route.method} ${route.url}`).toBe(404)
      expect(response.json()).toEqual({
        code: 'not_found',
        message: 'Projeto não encontrado.',
      })
    }
    const missing = await t.call({
      method: 'GET',
      url: '/companies/acme/projects/nada/agents/agent-1/messages',
      token,
    })
    expect(missing.json()).toEqual({
      code: 'not_found',
      message: 'Projeto não encontrado.',
    })
    expect(t.agents.data.messages).toEqual([])
  })

  it('member of the project talks to the agent', async () => {
    const { token } = await ana('member', ['p1'])

    expect((await send(token, 'oi')).statusCode).toBe(202)
  })

  it('agent of another company → 404', async () => {
    const { token } = await ana()

    const response = await send(
      token,
      'oi',
      '/companies/acme/projects/p1/agents/agent-beta',
    )

    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({ message: 'Agente não encontrado.' })
  })

  it('project of another company under this company URL → 404', async () => {
    const { token } = await ana()

    const response = await send(
      token,
      'oi',
      '/companies/acme/projects/p-beta/agents/agent-1',
    )

    expect(response.statusCode).toBe(404)
  })

  it('run of someone else → 404 on events and cancel', async () => {
    const { token } = await ana()
    const runId = await runningRun(token)
    // Bia, também dona, não vê a execução do chat de Ana
    const biaId = await seedUser(t.deps, { email: 'bia@exemplo.com' })
    await t.deps.memberships.create({
      id: 'm-bia',
      userId: biaId,
      companyId: 'acme',
      role: 'owner',
      projectIds: [],
    })
    const bia = (await seedSession(t.deps, { userId: biaId })).accessToken

    for (const route of routes(runId).slice(2)) {
      const response = await t.call({ ...route, token: bia })
      expect(response.statusCode).toBe(404)
      expect(response.json()).toEqual({
        code: 'not_found',
        message: 'Execução não encontrada.',
      })
    }
  })
})

describe('GET …/runs/:runId/events (SSE)', () => {
  it('SSE replays stored events after seq then live, closes on finished', async () => {
    const { token } = await ana()
    const runId = await runningRun(token)
    await store(delta(runId, 0, 'ignorado'))
    await store(delta(runId, 1, 'Lendo'))
    const subscribe = vi.spyOn(t.container.agents.runHub, 'subscribe')

    const pending = t.call({
      method: 'GET',
      url: `${CHAT}/runs/${runId}/events?after=0`,
      token,
      headers: { origin: WEB },
    })
    await vi.waitFor(() => expect(subscribe).toHaveBeenCalled())
    // publicados como o RecordRunnerEvent faz depois de gravar
    for (const event of [delta(runId, 2, ' o site'), finished(runId, 3)]) {
      await store(event)
      t.container.agents.runHub.publish(runId, event)
    }
    const response = await pending

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toBe('text/event-stream')
    expect(response.headers['cache-control']).toBe('no-cache')
    expect(response.headers.connection).toBe('keep-alive')
    expect(response.headers['access-control-allow-origin']).toBe(WEB)
    expect(response.body).toBe(
      sse(delta(runId, 1, 'Lendo')) +
        sse(delta(runId, 2, ' o site')) +
        sse(finished(runId, 3)),
    )
  })

  it('finished run: replays everything (after defaults to -1) and closes', async () => {
    const { token } = await ana()
    const runId = await runningRun(token)
    await store(delta(runId, 0, 'a'))
    await store(finished(runId, 1))
    await t.agents.runs.update(runId, { status: 'completed' })

    const response = await t.call({
      method: 'GET',
      url: `${CHAT}/runs/${runId}/events`,
      token,
    })

    expect(response.body).toBe(
      sse(delta(runId, 0, 'a')) + sse(finished(runId, 1)),
    )
  })

  it.each(['-2', '1.5', 'x'])('after=%s → 422', async (after) => {
    const { token } = await ana()

    const response = await t.call({
      method: 'GET',
      url: `${CHAT}/runs/run-1/events?after=${after}`,
      token,
    })

    expect(response.statusCode).toBe(422)
  })

  it('heartbeat while waiting; client leaving unsubscribes', async () => {
    const { token } = await ana('owner', [], { sseHeartbeatMs: 5 })
    const runId = await runningRun(token)
    const unsubscribed = vi.fn()
    const hub = t.container.agents.runHub
    const subscribe = hub.subscribe.bind(hub)
    vi.spyOn(hub, 'subscribe').mockImplementation((id, listener) => {
      const unsubscribe = subscribe(id, listener)
      return () => {
        unsubscribed()
        unsubscribe()
      }
    })
    const address = await t.app.listen({ host: '127.0.0.1', port: 0 })
    const controller = new AbortController()

    const response = await fetch(`${address}${CHAT}/runs/${runId}/events`, {
      headers: { authorization: `Bearer ${token}`, origin: WEB },
      signal: controller.signal,
    })
    expect(response.headers.get('access-control-allow-origin')).toBe(WEB)
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    let received = ''
    while (!received.includes(': ping\n\n: ping\n\n')) {
      const { value } = await reader.read()
      received += decoder.decode(value)
    }
    controller.abort()
    await reader.cancel().catch(() => undefined)

    await vi.waitFor(() => expect(unsubscribed).toHaveBeenCalled())
    // depois de sair, publicar não escreve em resposta fechada
    t.container.agents.runHub.publish(runId, delta(runId, 0, 'tarde'))
  })
  it('client leaving while the replay is still reading: no subscription nor heartbeat left', async () => {
    const { token } = await ana('owner', [], { sseHeartbeatMs: 5 })
    const runId = await runningRun(token)
    const hub = t.container.agents.runHub
    const listeners = () =>
      (
        hub as unknown as { listeners: Map<string, Set<unknown>> }
      ).listeners.get(runId)?.size ?? 0
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const listAfter = t.agents.runEvents.listAfter.bind(t.agents.runEvents)
    const reading = vi.fn()
    vi.spyOn(t.agents.runEvents, 'listAfter').mockImplementation(
      async (id, seq) => {
        reading()
        await gate
        return listAfter(id, seq)
      },
    )
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval')
    const address = await t.app.listen({ host: '127.0.0.1', port: 0 })
    const controller = new AbortController()

    const request = fetch(`${address}${CHAT}/runs/${runId}/events`, {
      headers: { authorization: `Bearer ${token}` },
      signal: controller.signal,
    }).catch(() => undefined)
    await vi.waitFor(() => expect(reading).toHaveBeenCalled())
    expect(listeners()).toBe(1)
    controller.abort()
    await request
    await vi.waitFor(async () => {
      const open = await new Promise<number>((resolve, reject) =>
        t.app.server.getConnections((error, count) =>
          error ? reject(error) : resolve(count),
        ),
      )
      expect(open).toBe(0)
    })
    release()

    await vi.waitFor(() => expect(listeners()).toBe(0))
    expect(setIntervalSpy.mock.calls.filter(([, ms]) => ms === 5)).toHaveLength(
      0,
    )
    // publicar depois não escreve em resposta fechada
    hub.publish(runId, delta(runId, 0, 'tarde'))
  })
})

describe('POST …/runs/:runId/cancel', () => {
  it('cancel enqueues run.cancel', async () => {
    const { token } = await ana()
    const runId = await runningRun(token)

    const response = await t.call({
      method: 'POST',
      url: `${CHAT}/runs/${runId}/cancel`,
      token,
    })

    expect(response.statusCode).toBe(202)
    expect(response.body).toBe('')
    const pending = await t.agents.cloudCommands.listPending('runner-1')
    expect(pending.map((c) => c.payload)).toContainEqual({
      type: 'run.cancel',
      runId,
    })
  })

  it('run already finished: 202 without enqueueing', async () => {
    const { token } = await ana()
    const runId = await runningRun(token)
    await t.agents.runs.update(runId, { status: 'completed' })

    const response = await t.call({
      method: 'POST',
      url: `${CHAT}/runs/${runId}/cancel`,
      token,
    })

    expect(response.statusCode).toBe(202)
    const pending = await t.agents.cloudCommands.listPending('runner-1')
    expect(pending.map((c) => c.type)).toEqual(['chat.message'])
  })
})
