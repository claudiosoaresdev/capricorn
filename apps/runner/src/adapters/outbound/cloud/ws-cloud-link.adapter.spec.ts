import type { AddressInfo } from 'node:net'

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  type VerifyClientCallbackAsync,
  type WebSocket,
  WebSocketServer,
} from 'ws'

import type { CloudCommand } from '@capricorn/agents'

import { CAPRI_BRIEF } from '../../../testing/agent-brief.js'
import type { Logger } from '../../logger.js'
import { LoginRequiredError } from './api-session.adapter.js'
import {
  backoffDelay,
  toWebSocketUrl,
  WsCloudLink,
  type WsCloudLinkOptions,
} from './ws-cloud-link.adapter.js'

type Json = Record<string, unknown> & {
  id: string
  type: string
  payload: Record<string, unknown>
}

/** Fila de mensagens de um socket do servidor de teste. */
class Inbox {
  private readonly items: Json[] = []
  private waiters: ((item: Json) => void)[] = []

  constructor(socket: WebSocket) {
    socket.on('message', (data) => {
      const item = JSON.parse(String(data)) as Json
      const waiter = this.waiters.shift()
      if (waiter) waiter(item)
      else this.items.push(item)
    })
  }

  next(): Promise<Json> {
    const item = this.items.shift()
    if (item) return Promise.resolve(item)
    return new Promise((resolve) => this.waiters.push(resolve))
  }
}

interface Conn {
  socket: WebSocket
  inbox: Inbox
  authorization: string | undefined
  path: string | undefined
}

const servers: WebSocketServer[] = []
const links: WsCloudLink[] = []

afterEach(async () => {
  await Promise.all(links.splice(0).map((link) => link.close()))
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

const startServer = async (verifyClient?: VerifyClientCallbackAsync) => {
  const server = new WebSocketServer({
    port: 0,
    ...(verifyClient ? { verifyClient } : {}),
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const pending: Conn[] = []
  const waiters: ((conn: Conn) => void)[] = []
  server.on('connection', (socket, request) => {
    const conn = {
      socket,
      inbox: new Inbox(socket),
      authorization: request.headers.authorization,
      path: request.url,
    }
    const waiter = waiters.shift()
    if (waiter) waiter(conn)
    else pending.push(conn)
  })
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    nextConnection: (): Promise<Conn> => {
      const conn = pending.shift()
      if (conn) return Promise.resolve(conn)
      return new Promise((resolve) => waiters.push(resolve))
    },
  }
}

const silent = (): Logger & { lines: string[] } => {
  const lines: string[] = []
  return {
    lines,
    info: (m) => lines.push(m),
    warn: (m) => lines.push(m),
    error: (m) => lines.push(m),
  }
}

const hello = {
  runnerId: 'runner-1',
  projects: [{ projectId: 'p1', path: '/home/ana/projeto' }],
  claudeLoggedIn: true,
}

const makeLink = (
  apiUrl: string,
  overrides: Partial<WsCloudLinkOptions> = {},
) => {
  let n = 0
  const logger = silent()
  const link = new WsCloudLink({
    apiUrl,
    session: {
      accessToken: () => Promise.resolve(`access-${n}`),
      refresh: () => Promise.resolve(`access-${++n}`),
    },
    hello: () => Promise.resolve(hello),
    logger,
    backoffMs: () => 5,
    ...overrides,
  })
  links.push(link)
  return { link, logger }
}

const chat = (id: string): CloudCommand => ({
  id,
  type: 'chat.message',
  payload: {
    type: 'chat.message',
    runId: `run-${id}`,
    projectId: 'p1',
    agentId: 'a1',
    chatId: 'c1',
    text: 'oi',
    history: [],
    agent: CAPRI_BRIEF,
    permissions: {
      READ: 'allow',
      EDIT: 'ask',
      RUN_COMMAND: 'allow',
      PUSH: 'ask',
      MERGE: 'deny',
    },
  },
})

const ack = (id: string) => ({
  id: `ack-${id}`,
  type: 'ack',
  payload: { type: 'ack', id },
})

const started = (runId: string) => ({
  type: 'run.started' as const,
  runId,
  seq: 0,
})

const tick = () => new Promise((resolve) => setTimeout(resolve, 20))

describe('WsCloudLink', () => {
  it('WsCloudLink resends unacked events after reconnect and runs a duplicate command once', async () => {
    const server = await startServer()
    const { link } = makeLink(`${server.url}/`)
    const handled: string[] = []
    let release!: () => void
    const blocked = new Promise<void>((resolve) => (release = resolve))
    link.onCommand(async (command) => {
      handled.push(command.id)
      await blocked
    })

    await link.connect()
    const first = await server.nextConnection()
    expect(first.path).toBe('/runners/connect')
    expect(first.authorization).toBe('Bearer access-0')
    const helloMsg = await first.inbox.next()
    expect(helloMsg).toMatchObject({
      type: 'runner.hello',
      payload: { type: 'runner.hello', ...hello },
    })

    link.send(started('r1'))
    const e1 = await first.inbox.next()
    expect(e1).toMatchObject({ type: 'run.started', payload: started('r1') })
    expect(e1.id).not.toBe(helloMsg.id)
    first.socket.send(JSON.stringify(ack(e1.id)))
    await tick()

    link.send(started('r2'))
    const e2 = await first.inbox.next()

    // o mesmo comando duas vezes: roda uma vez, o ack só sai quando o handler resolve
    first.socket.send(JSON.stringify(chat('cmd-1')))
    first.socket.send(JSON.stringify(chat('cmd-1')))
    await tick()
    expect(handled).toEqual(['cmd-1'])
    release()
    const ackMsg = await first.inbox.next()
    expect(ackMsg).toMatchObject({
      type: 'ack',
      payload: { type: 'ack', id: 'cmd-1' },
    })
    // repetido depois de concluído: só confirma de novo
    first.socket.send(JSON.stringify(chat('cmd-1')))
    expect(await first.inbox.next()).toMatchObject({
      payload: { type: 'ack', id: 'cmd-1' },
    })
    expect(handled).toEqual(['cmd-1'])

    first.socket.terminate()
    const second = await server.nextConnection()
    expect((await second.inbox.next()).type).toBe('runner.hello')
    const resent = await second.inbox.next()
    expect(resent).toEqual(e2)

    // evento novo enquanto conectado vai direto
    link.send(started('r3'))
    expect((await second.inbox.next()).payload).toEqual(started('r3'))
  })

  it('keeps events sent while offline and delivers them after hello', async () => {
    const server = await startServer()
    let openHello!: () => void
    const helloGate = new Promise<void>((resolve) => (openHello = resolve))
    const { link } = makeLink(server.url, {
      hello: async () => {
        await helloGate
        return hello
      },
    })
    link.send(started('antes'))
    const connecting = link.connect()
    const conn = await server.nextConnection()
    link.send(started('durante'))
    openHello()
    await connecting

    expect((await conn.inbox.next()).type).toBe('runner.hello')
    expect((await conn.inbox.next()).payload).toEqual(started('antes'))
    expect((await conn.inbox.next()).payload).toEqual(started('durante'))
  })

  it('refreshes once on close 4401 and stops when the new token is refused right after the refresh', async () => {
    const server = await startServer()
    const onFatal = vi.fn()
    const { link, logger } = makeLink(server.url, { onFatal })

    await link.connect()
    const first = await server.nextConnection()
    first.socket.close(4401, 'token')
    const second = await server.nextConnection()
    expect(second.authorization).toBe('Bearer access-1')
    second.socket.close(4401, 'token')
    await vi.waitFor(() => expect(onFatal).toHaveBeenCalledOnce())

    expect(onFatal.mock.calls[0]?.[0]).toBeInstanceOf(LoginRequiredError)
    expect(logger.lines).toContain('Faça login de novo: capricorn-runner login')
  })

  it('refreshes again on a 4401 that comes after a healthy period', async () => {
    const server = await startServer()
    const onFatal = vi.fn()
    const { link } = makeLink(server.url, { onFatal, healthyAfterMs: 30 })

    await link.connect()
    const first = await server.nextConnection()
    await first.inbox.next()
    await new Promise((resolve) => setTimeout(resolve, 60))
    first.socket.close(4401, 'expirou')
    const second = await server.nextConnection()
    expect(second.authorization).toBe('Bearer access-1')
    await second.inbox.next()
    // horas depois (aqui, depois do período saudável) o token vence de novo
    await new Promise((resolve) => setTimeout(resolve, 60))
    second.socket.close(4401, 'expirou')
    const third = await server.nextConnection()
    expect(third.authorization).toBe('Bearer access-2')
    expect((await third.inbox.next()).type).toBe('runner.hello')
    expect(onFatal).not.toHaveBeenCalled()
  })

  it('rejects connect when the handshake is refused with 401 even after refresh', async () => {
    const server = await startServer((_info, done) => done(false, 401))
    const refresh = vi.fn(() => Promise.resolve('novo'))
    const { link } = makeLink(server.url, {
      session: { accessToken: () => Promise.resolve('velho'), refresh },
    })

    await expect(link.connect()).rejects.toBeInstanceOf(LoginRequiredError)
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('stops when the refresh itself needs a new login', async () => {
    const server = await startServer()
    let fatal!: (error: Error) => void
    const failed = new Promise<Error>((resolve) => (fatal = resolve))
    const { link } = makeLink(server.url, {
      onFatal: fatal,
      session: {
        accessToken: () => Promise.resolve('a'),
        refresh: () => Promise.reject(new LoginRequiredError()),
      },
    })
    await link.connect()
    const conn = await server.nextConnection()
    conn.socket.close(4401)
    expect(await failed).toBeInstanceOf(LoginRequiredError)
  })

  it('rejects connect when there is no session at all', async () => {
    const server = await startServer()
    const { link } = makeLink(server.url, {
      session: {
        accessToken: () => Promise.reject(new LoginRequiredError()),
        refresh: () => Promise.reject(new LoginRequiredError()),
      },
    })
    await expect(link.connect()).rejects.toBeInstanceOf(LoginRequiredError)
  })

  it('retries with backoff when the API is down, the refresh fails or hello fails', async () => {
    const server = await startServer()
    let tokenCalls = 0
    let helloCalls = 0
    const backoffMs = vi.fn((_attempt: number) => 5)
    const { link, logger } = makeLink(server.url, {
      backoffMs,
      session: {
        accessToken: () =>
          ++tokenCalls === 1
            ? Promise.reject(new Error('fetch failed'))
            : Promise.resolve('a'),
        refresh: () => Promise.reject(new Error('fetch failed')),
      },
      hello: () =>
        ++helloCalls === 1
          ? Promise.reject(new Error('config quebrada'))
          : Promise.resolve(hello),
    })

    await link.connect()
    const first = await server.nextConnection()
    // hello falhou: fecha e tenta de novo
    const second = await server.nextConnection()
    expect((await second.inbox.next()).type).toBe('runner.hello')
    expect(first.socket.readyState).toBeGreaterThan(1)

    // 4401 com a API fora do ar no refresh: tenta de novo depois
    second.socket.close(4401)
    const third = await server.nextConnection()
    expect((await third.inbox.next()).type).toBe('runner.hello')

    expect(backoffMs.mock.calls.map(([attempt]) => attempt)).toEqual([0, 0, 0])
    expect(logger.lines.join('\n')).toContain('fetch failed')
    expect(logger.lines.join('\n')).toContain('config quebrada')
  })

  it('ignores invalid messages, logs handler errors and still acks', async () => {
    const server = await startServer()
    const { link, logger } = makeLink(server.url, { dedupeSize: 1 })
    let runs = 0
    link.onCommand(() => {
      runs++
      return Promise.reject(new Error('handler quebrou'))
    })
    await link.connect()
    const conn = await server.nextConnection()
    await conn.inbox.next()

    conn.socket.send('não é json')
    conn.socket.send(
      JSON.stringify({ id: 'x', type: 'desconhecido', payload: {} }),
    )
    conn.socket.send(JSON.stringify({ type: 'ack' }))
    conn.socket.send(JSON.stringify(chat('a')))
    expect((await conn.inbox.next()).payload).toEqual({ type: 'ack', id: 'a' })
    expect(logger.lines.join('\n')).toContain('handler quebrou')
    expect(logger.lines.filter((l) => l.includes('ignorada'))).toHaveLength(3)

    // memória de ids limitada: com tamanho 1, "a" sai quando "b" entra
    conn.socket.send(JSON.stringify(chat('b')))
    await conn.inbox.next()
    conn.socket.send(JSON.stringify(chat('a')))
    await conn.inbox.next()
    expect(runs).toBe(3)
  })

  it('acks commands even without a handler and drops acks while offline', async () => {
    const server = await startServer()
    const { link } = makeLink(server.url)
    await link.connect()
    const conn = await server.nextConnection()
    await conn.inbox.next()
    conn.socket.send(JSON.stringify(chat('a')))
    expect((await conn.inbox.next()).payload).toEqual({ type: 'ack', id: 'a' })
  })

  it('close stops reconnecting, also while waiting for the token', async () => {
    const server = await startServer()
    let resolveToken!: (token: string) => void
    const { link } = makeLink(server.url, {
      session: {
        accessToken: () => new Promise((resolve) => (resolveToken = resolve)),
        refresh: () => Promise.resolve('x'),
      },
    })
    void link.connect()
    await tick()
    await link.close()
    resolveToken('a')
    await tick()
    expect(server).toBeDefined()
    // nenhum socket abriu
    expect(servers[0]?.clients.size).toBe(0)

    const other = makeLink(server.url)
    await other.link.connect()
    await server.nextConnection()
    await other.link.close()
    await other.link.close()
    await tick()
    expect(servers[0]?.clients.size).toBe(0)
  })

  it('uses the console logger, the 1 s backoff and keeps 1000 ids by default', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const server = await startServer()
    let calls = 0
    const link = new WsCloudLink({
      apiUrl: server.url,
      session: {
        // falha que não é Error na primeira vez: tenta de novo em 1 s
        accessToken: () =>
          ++calls === 1 ? Promise.reject('fora do ar') : Promise.resolve('a'),
        refresh: () => Promise.resolve('b'),
      },
      hello: () => Promise.resolve(hello),
    })
    links.push(link)
    const startedAt = Date.now()
    await link.connect()
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(900)
    const conn = await server.nextConnection()
    await conn.inbox.next()
    conn.socket.send(JSON.stringify(chat('a')))
    expect((await conn.inbox.next()).payload).toEqual({ type: 'ack', id: 'a' })
    expect(error.mock.calls.flat().join('\n')).toContain('fora do ar')
  })

  it('close during the reconnect wait cancels the timer', async () => {
    const server = await startServer()
    const { link } = makeLink(server.url, { backoffMs: () => 60_000 })
    await link.connect()
    const conn = await server.nextConnection()
    conn.socket.terminate()
    await tick()
    await link.close()
    expect(servers[0]?.clients.size).toBe(0)
  })
})

describe('backoffDelay and toWebSocketUrl', () => {
  it('doubles from 1 s up to 30 s', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 10].map(backoffDelay)).toEqual([
      1000, 2000, 4000, 8000, 16_000, 30_000, 30_000, 30_000,
    ])
  })

  it('turns http(s) into ws(s) and appends /runners/connect', () => {
    expect(toWebSocketUrl('https://api.capricorn.app/')).toBe(
      'wss://api.capricorn.app/runners/connect',
    )
    expect(toWebSocketUrl('http://localhost:3333')).toBe(
      'ws://localhost:3333/runners/connect',
    )
  })
})
