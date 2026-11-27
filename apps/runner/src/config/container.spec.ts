import type { AddressInfo } from 'node:net'
import { PassThrough } from 'node:stream'

import { afterEach, describe, expect, it } from 'vitest'
import { type WebSocket, WebSocketServer } from 'ws'

import {
  ApiSession,
  LoginRequiredError,
} from '../adapters/outbound/cloud/api-session.adapter.js'
import type { AgentBrainPort } from '../application/ports/outbound/agent-brain.port.js'
import type {
  KeyName,
  KeyVaultPort,
} from '../application/ports/outbound/key-vault.port.js'
import type { RunnerConfig } from '../domain/runner-config.js'
import { CAPRI_BRIEF } from '../testing/agent-brief.js'
import { createContainer } from './container.js'

type Json = { id: string; type: string; payload: Record<string, unknown> }

const servers: WebSocketServer[] = []

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          for (const client of server.clients) client.terminate()
          server.close(() => resolve())
        }),
    ),
  )
})

/** Servidor de teste; com `autoAck`, confirma cada evento `run.*` como a nuvem faria. */
const startServer = async (autoAck = false) => {
  const server = new WebSocketServer({ port: 0 })
  servers.push(server)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const connections: {
    socket: WebSocket
    auth?: string
    inbox: Json[]
    closed: boolean
  }[] = []
  server.on('connection', (socket, request) => {
    const conn = {
      socket,
      inbox: [] as Json[],
      closed: false,
      ...(request.headers.authorization
        ? { auth: request.headers.authorization }
        : {}),
    }
    socket.on('message', (data) => {
      const message = JSON.parse(String(data)) as Json
      conn.inbox.push(message)
      if (autoAck && message.type.startsWith('run.')) {
        socket.send(
          JSON.stringify({
            id: `ack-${message.id}`,
            type: 'ack',
            payload: { type: 'ack', id: message.id },
          }),
        )
      }
    })
    socket.on('close', () => (conn.closed = true))
    connections.push(conn)
  })
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    connections,
  }
}

const waitFor = async (check: () => boolean) => {
  for (let i = 0; i < 200 && !check(); i++) {
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  expect(check()).toBe(true)
}

const setup = (
  apiUrl: string,
  refreshToken?: string,
  shutdownTimeoutMs?: number,
) => {
  const inspected: { path: string; linked: unknown }[] = []
  const saved: RunnerConfig[] = []
  const config: RunnerConfig = {
    apiUrl,
    runnerId: 'runner-1',
    projects: [{ projectId: 'p1', companyId: 'c1', path: '/home/ana/projeto' }],
  }
  const keys = new Map<KeyName, string>(
    refreshToken === undefined ? [] : [['refresh-token', refreshToken]],
  )
  const vault: KeyVaultPort = {
    get: (name) => Promise.resolve(keys.get(name)),
    set: (name, value) => {
      keys.set(name, value)
      return Promise.resolve()
    },
  }
  let n = 0
  const fetchFake = (() =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          accessToken: `access-${++n}`,
          refreshToken: `refresh-${n}`,
          sessionId: 's',
          expiresIn: 900,
        }),
        { status: 200 },
      ),
    )) as unknown as typeof fetch
  const signals: AbortSignal[] = []
  const brain: AgentBrainPort = {
    async *reply(input) {
      signals.push(input.signal)
      if (input.text === 'espera') {
        await new Promise<void>((resolve) =>
          input.signal.addEventListener('abort', () => resolve()),
        )
      }
      yield { kind: 'text', text: `cwd ${input.cwd}` }
      yield {
        kind: 'done',
        text: 'ok',
        costUsd: 0,
        inputTokens: 1,
        outputTokens: 1,
      }
    },
  }
  const stop = new AbortController()
  const logs: string[] = []
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  let printed = ''
  stdout.on('data', (chunk) => (printed += String(chunk)))
  stderr.on('data', (chunk) => (printed += String(chunk)))
  const container = createContainer({
    config: {
      load: () => Promise.resolve(config),
      save: (next) => {
        saved.push(next)
        return Promise.resolve()
      },
    },
    picker: { pick: () => Promise.resolve('/home/ana/escolhida') },
    inspector: {
      inspect: (path, linked) => {
        inspected.push({ path, linked })
        return Promise.resolve({ path, name: 'x' } as never)
      },
    },
    keys: vault,
    claudeAuth: { isLoggedIn: () => Promise.resolve(true) },
    brain,
    fetch: fetchFake,
    logger: {
      info: (m) => logs.push(m),
      warn: (m) => logs.push(m),
      error: (m) => logs.push(m),
    },
    stopSignal: () => stop.signal,
    ...(shutdownTimeoutMs === undefined ? {} : { shutdownTimeoutMs }),
    stdin: Object.assign(new PassThrough(), { isTTY: false }),
    stdout,
    stderr,
    cwd: () => '/tmp/aqui',
  })
  return {
    container,
    stop,
    logs,
    keys,
    signals,
    inspected,
    saved,
    printed: () => printed,
  }
}

describe('createContainer', () => {
  it('starts the runner: hello, chat in stream, cancel, and stops on the signal', async () => {
    const server = await startServer(true)
    const { container, stop, logs, keys } = setup(server.url, 'refresh-0')

    const running = container.startRunner()
    await waitFor(() => server.connections[0]?.inbox.length === 1)
    const conn = server.connections[0]!
    expect(conn.auth).toBe('Bearer access-1')
    expect(keys.get('refresh-token')).toBe('refresh-1')
    expect(conn.inbox[0]).toMatchObject({
      type: 'runner.hello',
      payload: {
        runnerId: 'runner-1',
        projects: [{ projectId: 'p1', path: '/home/ana/projeto' }],
        claudeLoggedIn: true,
      },
    })

    conn.socket.send(
      JSON.stringify({
        id: 'cmd-1',
        type: 'chat.message',
        payload: {
          type: 'chat.message',
          runId: 'r1',
          projectId: 'p1',
          agentId: 'a1',
          chatId: 'c1',
          text: 'oi',
          history: [],
          agent: CAPRI_BRIEF,
        },
      }),
    )
    conn.socket.send(
      JSON.stringify({
        id: 'cmd-2',
        type: 'run.cancel',
        payload: { type: 'run.cancel', runId: 'r1' },
      }),
    )
    await waitFor(() => conn.inbox.filter((m) => m.type === 'ack').length === 2)

    const runEvents = conn.inbox.filter((m) => m.type.startsWith('run.'))
    expect(runEvents.map((m) => m.payload)).toEqual([
      { type: 'run.started', runId: 'r1', seq: 0 },
      { type: 'run.delta', runId: 'r1', seq: 1, text: 'cwd /home/ana/projeto' },
      expect.objectContaining({ type: 'run.finished', seq: 2 }),
    ])
    expect(logs).toContain('Runner ligado. Para sair, Ctrl+C.')

    stop.abort()
    await running
    await waitFor(() => conn.socket.readyState === conn.socket.CLOSED)
  })

  const sendChat = (socket: WebSocket, id: string, text: string) =>
    socket.send(
      JSON.stringify({
        id,
        type: 'chat.message',
        payload: {
          type: 'chat.message',
          runId: `run-${id}`,
          projectId: 'p1',
          agentId: 'a1',
          chatId: 'c1',
          text,
          history: [],
          agent: CAPRI_BRIEF,
        },
      }),
    )

  it('answers folder.pick, folder.inspect and project.link with runner.reply', async () => {
    const server = await startServer(true)
    const { container, stop, inspected, saved } = setup(server.url, 'refresh-0')
    const running = container.startRunner()
    await waitFor(() => server.connections[0]?.inbox.length === 1)
    const conn = server.connections[0]!
    const command = (id: string, payload: Record<string, unknown>) =>
      conn.socket.send(JSON.stringify({ id, type: payload.type, payload }))
    command('c1', { type: 'folder.pick', requestId: 'r1' })
    command('c2', {
      type: 'folder.inspect',
      requestId: 'r2',
      path: '/home/ana/app',
    })
    command('c3', {
      type: 'project.link',
      requestId: 'r3',
      projectId: 'p2',
      companyId: 'c1',
      path: '/home/ana/app',
    })
    await waitFor(() => conn.inbox.filter((m) => m.type === 'ack').length === 3)

    const replies = conn.inbox
      .filter((m) => m.type === 'runner.reply')
      .map((m) => m.payload)
    expect(replies).toEqual([
      {
        type: 'runner.reply',
        requestId: 'r1',
        ok: true,
        data: { path: '/home/ana/escolhida' },
      },
      {
        type: 'runner.reply',
        requestId: 'r2',
        ok: true,
        data: { path: '/home/ana/app', name: 'x' },
      },
      { type: 'runner.reply', requestId: 'r3', ok: true, data: {} },
    ])
    expect(inspected).toEqual([
      {
        path: '/home/ana/app',
        linked: [
          { projectId: 'p1', companyId: 'c1', path: '/home/ana/projeto' },
        ],
      },
    ])
    expect(saved[0]?.projects.map((p) => p.projectId)).toEqual(['p1', 'p2'])

    stop.abort()
    await running
  })

  it('on stop, aborts the runs and delivers run.finished cancelled and the command ack before closing', async () => {
    const server = await startServer(true)
    const { container, stop, signals } = setup(server.url, 'refresh-0')
    const running = container.startRunner()
    await waitFor(() => server.connections[0]?.inbox.length === 1)
    const conn = server.connections[0]!
    sendChat(conn.socket, 'cmd-1', 'espera')
    await waitFor(() => signals.length === 1)

    stop.abort()
    await running
    await waitFor(() => conn.closed)

    expect(signals[0]?.aborted).toBe(true)
    expect(conn.inbox.map((m) => m.payload)).toEqual([
      expect.objectContaining({ type: 'runner.hello' }),
      { type: 'run.started', runId: 'run-cmd-1', seq: 0 },
      {
        type: 'run.delta',
        runId: 'run-cmd-1',
        seq: 1,
        text: 'cwd /home/ana/projeto',
      },
      expect.objectContaining({
        type: 'run.finished',
        runId: 'run-cmd-1',
        seq: 2,
        status: 'cancelled',
      }),
      { type: 'ack', id: 'cmd-1' },
    ])
    expect(server.connections).toHaveLength(1)
  })

  it('does not wait forever for acks that never come when stopping', async () => {
    const server = await startServer(false)
    const { container, stop, signals } = setup(server.url, 'refresh-0', 50)
    const running = container.startRunner()
    await waitFor(() => server.connections[0]?.inbox.length === 1)
    const conn = server.connections[0]!
    sendChat(conn.socket, 'cmd-1', 'espera')
    await waitFor(() => signals.length === 1)

    const stoppedAt = Date.now()
    stop.abort()
    await running
    expect(Date.now() - stoppedAt).toBeLessThan(1000)
    await waitFor(() => conn.closed)
    // os eventos saíram (sem ack da nuvem, ficaram só no outbox)
    expect(conn.inbox.at(-1)?.payload).toEqual({ type: 'ack', id: 'cmd-1' })
  })

  it('fails start when there is no login, and when the API refuses the token for good', async () => {
    const server = await startServer()
    const noLogin = setup(server.url)
    await expect(noLogin.container.startRunner()).rejects.toBeInstanceOf(
      LoginRequiredError,
    )

    const refused = setup(server.url, 'refresh-0')
    const running = refused.container.startRunner()
    await waitFor(() => server.connections.length === 1)
    server.connections[0]!.socket.close(4401)
    await waitFor(() => server.connections.length === 2)
    server.connections[1]!.socket.close(4401)
    await expect(running).rejects.toBeInstanceOf(LoginRequiredError)
  })

  it('stops right after connecting when the stop signal already fired', async () => {
    const server = await startServer()
    const { container, stop } = setup(server.url, 'refresh-0')
    stop.abort()
    await container.startRunner()
    expect(server.connections).toHaveLength(1)
  })

  it('wires the CLI io and the API session', async () => {
    const { container, printed } = setup('http://api.test')
    container.out('saída')
    container.err('erro')
    expect(printed()).toBe('saída\nerro\n')
    expect(container.cwd()).toBe('/tmp/aqui')
    expect(container.session('http://api.test')).toBeInstanceOf(ApiSession)
    const prompter = container.prompter()
    prompter.close()
    expect(await container.keys.get('refresh-token')).toBeUndefined()
  })

  it('builds the real adapters by default', () => {
    const container = createContainer({
      stopSignal: () => new AbortController().signal,
    })
    expect(typeof container.startRunner).toBe('function')
    expect(container.cwd()).toBe(process.cwd())
    expect(container.session('http://api.test')).toBeInstanceOf(ApiSession)
  })
})
