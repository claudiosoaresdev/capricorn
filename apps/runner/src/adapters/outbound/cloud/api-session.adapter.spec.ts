import { hostname } from 'node:os'

import { describe, expect, it } from 'vitest'

import type {
  KeyName,
  KeyVaultPort,
} from '../../../application/ports/outbound/key-vault.port.js'
import {
  ApiError,
  ApiSession,
  LOGIN_AGAIN,
  LoginRequiredError,
} from './api-session.adapter.js'

interface Call {
  readonly method: string
  readonly path: string
  readonly headers: Record<string, string>
  readonly body: unknown
}

type Route = (call: Call) => Response | Promise<Response>

const json = (
  status: number,
  body: unknown,
  headers: [string, string][] = [],
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: [['content-type', 'application/json'], ...headers],
  })

const pair = (n: number) => ({
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
  sessionId: 'sess-1',
  expiresIn: 900,
})

const setup = (
  routes: Record<string, Route>,
  stored: Partial<Record<KeyName, string>> = {},
) => {
  const calls: Call[] = []
  const keys = new Map<KeyName, string>(
    Object.entries(stored) as [KeyName, string][],
  )
  const vault: KeyVaultPort = {
    get: (name) => Promise.resolve(keys.get(name)),
    set: (name, value) => {
      keys.set(name, value)
      return Promise.resolve()
    },
  }
  let now = 1_000_000
  const fetchFake = async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = new URL(String(input))
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body:
        init?.body === undefined ? undefined : JSON.parse(String(init.body)),
    }
    calls.push(call)
    const route = routes[`${call.method} ${call.path}`]
    if (route === undefined) throw new Error(`rota inesperada ${call.path}`)
    return route(call)
  }
  const session = new ApiSession({
    apiUrl: 'http://api.test/',
    keys: vault,
    fetch: fetchFake as typeof fetch,
    hostname: 'mac-da-ana',
    now: () => now,
  })
  return {
    session,
    calls,
    keys,
    advance: (ms: number) => (now += ms),
  }
}

describe('ApiSession', () => {
  it('logs in with the e-mail code as Runner · hostname and keeps the refresh only in the keychain', async () => {
    const { session, calls, keys } = setup({
      'POST /auth/login/code/request': () =>
        new Response(null, { status: 202 }),
      'POST /auth/login/code/verify': () => json(200, pair(1)),
    })

    await session.requestLoginCode('ana@x.com')
    const step = await session.verifyLoginCode('ana@x.com', '123456')

    expect(step).toEqual({ status: 'done' })
    expect(
      calls.map(({ method, path, body }) => ({ method, path, body })),
    ).toEqual([
      {
        method: 'POST',
        path: '/auth/login/code/request',
        body: { email: 'ana@x.com', deviceName: 'Runner · mac-da-ana' },
      },
      {
        method: 'POST',
        path: '/auth/login/code/verify',
        body: {
          email: 'ana@x.com',
          code: '123456',
          deviceName: 'Runner · mac-da-ana',
        },
      },
    ])
    expect(calls[0]?.headers['content-type']).toBe('application/json')
    expect(keys.get('refresh-token')).toBe('refresh-1')
    // access só em memória: não precisa de refresh
    expect(await session.accessToken()).toBe('access-1')
    expect(calls).toHaveLength(2)
  })

  it('logs in with e-mail and password as a desktop device and keeps only the tokens', async () => {
    const { session, calls, keys } = setup({
      'POST /auth/login': () => json(200, pair(1)),
    })

    expect(
      await session.loginWithPassword('ana@x.com', 'senha-forte-1'),
    ).toEqual({ status: 'done' })

    expect(
      calls.map(({ method, path, body }) => ({ method, path, body })),
    ).toEqual([
      {
        method: 'POST',
        path: '/auth/login',
        body: {
          email: 'ana@x.com',
          password: 'senha-forte-1',
          deviceName: 'Runner · mac-da-ana',
          deviceKind: 'desktop',
        },
      },
    ])
    expect(keys.get('refresh-token')).toBe('refresh-1')
    expect(await session.accessToken()).toBe('access-1')
  })

  it('returns the second-step challenge from the password login', async () => {
    const { session, keys } = setup({
      'POST /auth/login': () =>
        json(200, { mfaRequired: true, challengeToken: 'ch-9' }),
    })

    expect(await session.loginWithPassword('ana@x.com', 'x')).toEqual({
      status: 'mfa',
      challengeToken: 'ch-9',
    })
    expect(keys.get('refresh-token')).toBeUndefined()
  })

  it('maps password login failures to ApiError with the API message', async () => {
    const { session } = setup({
      'POST /auth/login': () =>
        json(401, {
          code: 'invalid_credentials',
          message: 'E-mail ou senha inválidos.',
        }),
    })

    await expect(
      session.loginWithPassword('ana@x.com', 'errada'),
    ).rejects.toMatchObject({
      status: 401,
      code: 'invalid_credentials',
      message: 'E-mail ou senha inválidos.',
    })
  })

  it('asks for the second step and accepts the app code or a recovery code', async () => {
    const { session, calls, keys } = setup({
      'POST /auth/login/code/verify': () =>
        json(200, {
          mfaRequired: true,
          challengeToken: 'ch-1',
          expiresIn: 300,
        }),
      'POST /auth/2fa/verify': ({ body }) =>
        json(200, (body as { code?: string }).code ? pair(2) : pair(3)),
    })

    expect(await session.verifyLoginCode('ana@x.com', '123456')).toEqual({
      status: 'mfa',
      challengeToken: 'ch-1',
    })
    await session.verifyTwoFactor('ch-1', ' 654321 ')
    expect(keys.get('refresh-token')).toBe('refresh-2')
    await session.verifyTwoFactor('ch-1', 'abcd-efgh')
    expect(keys.get('refresh-token')).toBe('refresh-3')

    expect(calls.slice(1).map((call) => call.body)).toEqual([
      {
        challengeToken: 'ch-1',
        code: '654321',
        deviceName: 'Runner · mac-da-ana',
      },
      {
        challengeToken: 'ch-1',
        recoveryCode: 'abcd-efgh',
        deviceName: 'Runner · mac-da-ana',
      },
    ])
  })

  it('ApiSession refreshes with cap_refresh cookie and stores the new refresh token', async () => {
    const { session, calls, keys } = setup(
      { 'POST /auth/refresh': () => json(200, pair(4)) },
      { 'refresh-token': 'refresh-old' },
    )

    expect(await session.accessToken()).toBe('access-4')

    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/auth/refresh',
        headers: {
          'content-type': 'application/json',
          cookie: 'cap_refresh=refresh-old',
        },
        body: { refreshToken: 'refresh-old' },
      },
    ])
    expect(keys.get('refresh-token')).toBe('refresh-4')
  })

  it('takes the new refresh token from the cap_refresh Set-Cookie when the body has none', async () => {
    const { session, keys } = setup(
      {
        'POST /auth/refresh': () =>
          json(
            200,
            { accessToken: 'access-5', sessionId: 's', expiresIn: 900 },
            [
              ['set-cookie', 'outro=x; Path=/'],
              [
                'set-cookie',
                'cap_refresh=refresh-5; Path=/auth; HttpOnly; SameSite=Lax',
              ],
            ],
          ),
      },
      { 'refresh-token': 'refresh-old' },
    )

    expect(await session.accessToken()).toBe('access-5')
    expect(keys.get('refresh-token')).toBe('refresh-5')
  })

  it('keeps the old refresh token when the response brings no new one', async () => {
    const { session, keys } = setup(
      {
        'POST /auth/refresh': () =>
          json(200, {
            accessToken: 'access-6',
            sessionId: 's',
            expiresIn: 900,
          }),
      },
      { 'refresh-token': 'refresh-old' },
    )
    expect(await session.accessToken()).toBe('access-6')
    expect(keys.get('refresh-token')).toBe('refresh-old')
  })

  it('reuses the access token until close to expiry and shares one refresh between callers', async () => {
    let n = 10
    const { session, calls, advance } = setup(
      { 'POST /auth/refresh': () => json(200, pair(n++)) },
      { 'refresh-token': 'refresh-old' },
    )

    const [a, b] = await Promise.all([
      session.accessToken(),
      session.accessToken(),
    ])
    expect([a, b]).toEqual(['access-10', 'access-10'])
    expect(calls).toHaveLength(1)

    advance(800_000)
    expect(await session.accessToken()).toBe('access-10')
    advance(80_000)
    expect(await session.accessToken()).toBe('access-11')
    expect(calls).toHaveLength(2)
    expect(calls[1]?.body).toEqual({ refreshToken: 'refresh-10' })
  })

  it('asks to log in again without a stored refresh token or when the API refuses it', async () => {
    const empty = setup({})
    await expect(empty.session.accessToken()).rejects.toThrow(LOGIN_AGAIN)

    const refused = setup(
      {
        'POST /auth/refresh': () =>
          json(401, { code: 'refresh_reuse', message: 'Sessão encerrada' }),
      },
      { 'refresh-token': 'refresh-old' },
    )
    await expect(refused.session.refresh()).rejects.toBeInstanceOf(
      LoginRequiredError,
    )
  })

  it('keeps the session on a non-401 refresh failure (deploy, rate limit): retryable ApiError, then success', async () => {
    const answers = [
      () => json(500, { code: 'internal', message: 'Algo deu errado' }),
      () => new Response('Bad Gateway', { status: 502 }),
      () => json(429, { code: 'rate_limited', message: 'Muitas tentativas' }),
      () => json(200, pair(7)),
    ]
    const { session, keys } = setup(
      { 'POST /auth/refresh': () => answers.shift()!() },
      { 'refresh-token': 'refresh-old' },
    )

    for (const status of [500, 502, 429]) {
      const error = await session.refresh().catch((e: unknown) => e)
      expect(error).toBeInstanceOf(ApiError)
      expect(error).not.toBeInstanceOf(LoginRequiredError)
      expect(error).toMatchObject({ status })
      expect(keys.get('refresh-token')).toBe('refresh-old')
    }
    expect(await session.accessToken()).toBe('access-7')
    expect(keys.get('refresh-token')).toBe('refresh-7')
  })

  it('turns API errors into ApiError with the API message (or a default)', async () => {
    const { session } = setup({
      'POST /auth/login/code/verify': () =>
        json(401, {
          code: 'invalid_code',
          message: 'Código inválido ou expirado.',
        }),
      'POST /auth/login/code/request': () =>
        new Response('<html>', { status: 502 }),
    })

    const error = await session
      .verifyLoginCode('ana@x.com', '000000')
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 401,
      code: 'invalid_code',
      message: 'Código inválido ou expirado.',
    })
    await expect(session.requestLoginCode('ana@x.com')).rejects.toMatchObject({
      status: 502,
      code: 'http_502',
      message: 'A API respondeu 502.',
    })
  })

  it('sends authorized requests with Bearer and retries once after refreshing on 401', async () => {
    let created = 0
    let n = 20
    const { session, calls } = setup(
      {
        'POST /auth/refresh': () => json(200, pair(n++)),
        'POST /companies/c1/projects': ({ headers }) =>
          headers.authorization === 'Bearer access-20'
            ? json(401, { code: 'invalid_token', message: 'expirado' })
            : json(201, { id: `p${++created}`, name: 'Site' }),
        'GET /me': () => new Response(null, { status: 204 }),
      },
      { 'refresh-token': 'refresh-old' },
    )

    const response = await session.request('POST', '/companies/c1/projects', {
      name: 'Site',
    })
    expect(response).toEqual({ status: 201, body: { id: 'p1', name: 'Site' } })
    expect(
      calls
        .filter((call) => call.path.startsWith('/companies'))
        .map((call) => call.headers.authorization),
    ).toEqual(['Bearer access-20', 'Bearer access-21'])

    expect(await session.request('GET', '/me')).toEqual({
      status: 204,
      body: undefined,
    })
  })

  it('uses the machine hostname, the global fetch and the clock by default', () => {
    const session = new ApiSession({
      apiUrl: 'http://api.test',
      keys: {
        get: () => Promise.resolve(undefined),
        set: () => Promise.resolve(),
      },
    })
    expect(session.deviceName).toBe(
      `Runner · ${hostname().replace(/\.local$/i, '')}`.slice(0, 40),
    )
  })

  it('strips a trailing .local and keeps the device name within 40 characters', () => {
    const keys = {
      get: () => Promise.resolve(undefined),
      set: () => Promise.resolve(),
    }
    const name = (host: string) =>
      new ApiSession({ apiUrl: 'http://api.test', keys, hostname: host })
        .deviceName

    expect(name('mac-da-ana')).toBe('Runner · mac-da-ana')
    expect(name('mac-da-ana.local')).toBe('Runner · mac-da-ana')
    const long = name('MacBook-Pro-de-Claudio-3446.local')
    expect(long.length).toBeLessThanOrEqual(40)
    expect(long.startsWith('Runner · MacBook-Pro-de-Claudio')).toBe(true)
    expect(long).not.toContain('.local')
    expect(name('x'.repeat(100)).length).toBe(40)
  })

  it('includes the first validation issue in the ApiError message on 422', async () => {
    const { session } = setup({
      'POST /auth/login/code/request': () =>
        json(422, {
          code: 'invalid_request',
          message: 'Confira os dados enviados.',
          issues: [{ path: 'deviceName', message: 'Use até 40 caracteres.' }],
        }),
    })
    await expect(session.requestLoginCode('ana@x.com')).rejects.toMatchObject({
      status: 422,
      message:
        'Confira os dados enviados. (deviceName: Use até 40 caracteres.)',
    })
  })

  it('handles 422 issues without a path or message', async () => {
    const { session } = setup({
      'POST /auth/login/code/request': () =>
        json(422, {
          code: 'invalid_request',
          message: 'Ruim.',
          issues: [{ message: 'Faltou.' }],
        }),
      'POST /auth/login/code/verify': () =>
        json(422, { code: 'invalid_request', message: 'Ruim.', issues: [{}] }),
    })
    await expect(session.requestLoginCode('a@x.com')).rejects.toMatchObject({
      message: 'Ruim. (Faltou.)',
    })
    await expect(session.verifyLoginCode('a@x.com', '1')).rejects.toMatchObject(
      {
        message: 'Ruim.',
      },
    )
  })
})
