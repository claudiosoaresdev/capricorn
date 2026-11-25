// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetRefreshCache } from '@/lib/session/refresh'
import {
  appRequest,
  mockApiFetch,
  sentToApi,
  setCookies,
} from '@/testing/route'

import { DELETE, GET, PATCH, POST } from './route'

const pair = {
  accessToken: 'at-2',
  refreshToken: 'rt-2',
  sessionId: 'sid',
  expiresIn: 900,
}
const session = { cap_at: 'at-1', cap_rt: 'rt-1' }
let fetchMock: ReturnType<typeof mockApiFetch>

beforeEach(() => {
  fetchMock = mockApiFetch()
  resetRefreshCache()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function context(...path: string[]) {
  return { params: Promise.resolve({ path }) }
}

describe('BFF /api/backend/[...path]', () => {
  it('repassa método, caminho, query e corpo, com o bearer do cookie', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ companyId: 'c1' }, { status: 201 }),
    )

    const response = await POST(
      appRequest('/api/backend/companies?x=1', {
        method: 'POST',
        json: { name: 'Capricorn Labs' },
        cookies: session,
      }),
      context('companies'),
    )

    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/companies?x=1')
    expect(sent.method).toBe('POST')
    expect(sent.body).toBe('{"name":"Capricorn Labs"}')
    expect(sent.headers.get('content-type')).toBe('application/json')
    expect(sent.headers.get('authorization')).toBe('Bearer at-1')
    expect(sent.headers.has('cookie')).toBe(false)
    expect(response.status).toBe(201)
    await expect(response.json()).resolves.toEqual({ companyId: 'c1' })
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('caminho com vários segmentos (codificados) e DELETE sem corpo', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    const response = await DELETE(
      appRequest('/api/backend/auth/sessions/a%20b', {
        method: 'DELETE',
        cookies: session,
      }),
      context('auth', 'sessions', 'a b'),
    )
    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/auth/sessions/a%20b')
    expect(sent.body).toBeUndefined()
    expect(response.status).toBe(204)
    expect(await response.text()).toBe('')
  })

  it('segmento "." ou ".." → 404 sem chamar a API', async () => {
    const response = await GET(
      appRequest('/api/backend/x', { cookies: session }),
      context('auth', '..', 'me'),
    )
    expect(response.status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('não repassa Authorization nem IP enviados pelo navegador', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({}))
    await GET(
      appRequest('/api/backend/me', {
        headers: {
          authorization: 'Bearer forjado',
          'x-forwarded-for': '6.6.6.6',
          'x-real-ip': '6.6.6.6',
          forwarded: 'for=6.6.6.6',
        },
      }),
      context('me'),
    )
    const { headers } = sentToApi(fetchMock)
    expect(headers.has('authorization')).toBe(false)
    expect(headers.has('x-forwarded-for')).toBe(false)
    expect(headers.has('x-real-ip')).toBe(false)
    expect(headers.has('forwarded')).toBe(false)
  })

  it('com TRUSTED_PROXY_HOPS=1 manda o IP do último salto', async () => {
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1')
    fetchMock.mockResolvedValueOnce(Response.json({}))
    await GET(
      appRequest('/api/backend/me', {
        headers: { 'x-forwarded-for': '6.6.6.6, 203.0.113.7' },
      }),
      context('me'),
    )
    expect(sentToApi(fetchMock).headers.get('x-forwarded-for')).toBe(
      '203.0.113.7',
    )
  })

  it('rota pública sem sessão: sem bearer, resposta como veio', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }))
    const response = await POST(
      appRequest('/api/backend/auth/signup', {
        method: 'POST',
        json: { name: 'Ana', email: 'a@x.dev', password: 'x'.repeat(12) },
      }),
      context('auth', 'signup'),
    )
    expect(sentToApi(fetchMock).headers.has('authorization')).toBe(false)
    expect(response.status).toBe(202)
  })

  it('401 público sem sessão (link inválido) passa direto, sem x-session-ended', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'invalid_token', message: 'x' }, { status: 401 }),
    )
    const response = await POST(
      appRequest('/api/backend/auth/verify-email', {
        method: 'POST',
        json: { token: 'x' },
      }),
      context('auth', 'verify-email'),
    )
    expect(response.status).toBe(401)
    expect(response.headers.has('x-session-ended')).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('access vencido: renova uma vez, grava os cookies novos e repete com o mesmo corpo', async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json({ code: 'invalid_token', message: 'x' }, { status: 401 }),
      )
      .mockResolvedValueOnce(Response.json(pair))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))

    const response = await PATCH(
      appRequest('/api/backend/auth/sessions/s1', {
        method: 'PATCH',
        json: { deviceName: 'Mac' },
        cookies: session,
      }),
      context('auth', 'sessions', 's1'),
    )

    expect(sentToApi(fetchMock, 1).url).toBe(
      'http://api.test:3333/auth/refresh',
    )
    const retry = sentToApi(fetchMock, 2)
    expect(retry.headers.get('authorization')).toBe('Bearer at-2')
    expect(retry.body).toBe('{"deviceName":"Mac"}')
    expect(response.status).toBe(204)
    const cookies = setCookies(response)
    expect(cookies.cap_at).toMatch(/^cap_at=at-2;/)
    expect(cookies.cap_rt).toMatch(/^cap_rt=rt-2;/)
  })

  it('sem cookie de access (venceu) e com refresh: renova antes', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(pair))
      .mockResolvedValueOnce(Response.json({ sessions: [] }))
    const response = await GET(
      appRequest('/api/backend/auth/sessions', { cookies: { cap_rt: 'rt-1' } }),
      context('auth', 'sessions'),
    )
    expect(sentToApi(fetchMock, 1).headers.get('authorization')).toBe(
      'Bearer at-2',
    )
    expect(response.status).toBe(200)
    expect(setCookies(response).cap_at).toMatch(/^cap_at=at-2;/)
  })

  it.each([
    'refresh_reuse',
    'session_revoked',
    'session_expired',
    'invalid_token',
  ])(
    'renovação recusada (%s) → limpa os cookies e 401 { code } com x-session-ended',
    async (code) => {
      fetchMock
        .mockResolvedValueOnce(
          Response.json({ code: 'invalid_token' }, { status: 401 }),
        )
        .mockResolvedValueOnce(Response.json({ code }, { status: 401 }))

      const response = await GET(
        appRequest('/api/backend/auth/sessions', { cookies: session }),
        context('auth', 'sessions'),
      )

      expect(response.status).toBe(401)
      expect(response.headers.get('x-session-ended')).toBe(code)
      await expect(response.json()).resolves.toMatchObject({ code })
      const cookies = setCookies(response)
      expect(cookies.cap_at).toMatch(/Max-Age=0/)
      expect(cookies.cap_rt).toMatch(/Max-Age=0/)
    },
  )

  it('pedidos simultâneos com o access vencido fazem uma só troca', async () => {
    const expired = () =>
      Response.json({ code: 'invalid_token' }, { status: 401 })
    let release!: (response: Response) => void
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/auth/refresh')) {
        return new Promise<Response>((resolve) => (release = resolve))
      }
      const auth = new Headers(init?.headers).get('authorization')
      return auth === 'Bearer at-2' ? Response.json({ ok: 1 }) : expired()
    })

    const calls = Promise.all(
      [1, 2, 3].map(() =>
        GET(appRequest('/api/backend/me', { cookies: session }), context('me')),
      ),
    )
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    release(Response.json(pair))
    const responses = await calls

    const refreshes = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith('/auth/refresh'),
    )
    expect(refreshes).toHaveLength(1)
    for (const response of responses) expect(response.status).toBe(200)
  })

  it.each([
    ['auth', 'login'],
    ['auth', 'login', 'code', 'verify'],
    ['auth', '2fa', 'verify'],
    ['auth', 'refresh'],
    ['auth', 'pairing', 'redeem'],
    ['auth', 'logout'],
    ['invites', 'accept'],
    ['Auth', 'Login'],
    ['auth', 'login', ''],
  ])(
    'rota que emite/encerra tokens %j → 404 sem chamar a API',
    async (...path) => {
      const response = await POST(
        appRequest(`/api/backend/${path.join('/')}`, {
          method: 'POST',
          json: { email: 'a@x.dev', password: 'x' },
          cookies: session,
        }),
        context(...path),
      )
      expect(response.status).toBe(404)
      expect(fetchMock).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['auth', 'signup'],
    ['auth', 'verify-email'],
    ['auth', 'password', 'forgot'],
    ['auth', 'password', 'reset'],
    ['auth', 'login', 'code', 'request'],
  ])(
    'rota pública %j: sem bearer e sem renovar, mesmo com sessão',
    async (...path) => {
      fetchMock.mockResolvedValueOnce(
        Response.json({ code: 'invalid_token' }, { status: 401 }),
      )
      const response = await POST(
        appRequest(`/api/backend/${path.join('/')}`, {
          method: 'POST',
          json: { token: 'x' },
          cookies: session,
        }),
        context(...path),
      )
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(sentToApi(fetchMock).headers.has('authorization')).toBe(false)
      expect(response.status).toBe(401)
      expect(response.headers.has('x-session-ended')).toBe(false)
      expect(response.headers.getSetCookie()).toEqual([])
    },
  )

  it('prévia do convite (POST público): sem bearer, sem renovar, com o corpo', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'invalid_token' }, { status: 401 }),
    )
    const response = await POST(
      appRequest('/api/backend/invites/preview', {
        method: 'POST',
        body: JSON.stringify({ token: 'abc' }),
        cookies: session,
      }),
      context('invites', 'preview'),
    )
    const sent = sentToApi(fetchMock)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(sent.url).toContain('/invites/preview')
    expect(sent.url).not.toContain('token')
    expect(sent.headers.has('authorization')).toBe(false)
    expect(response.status).toBe(401)
    expect(response.headers.has('x-session-ended')).toBe(false)
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it('verify-email/resend continua com bearer', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }))
    await POST(
      appRequest('/api/backend/auth/verify-email/resend', {
        method: 'POST',
        cookies: session,
      }),
      context('auth', 'verify-email', 'resend'),
    )
    expect(sentToApi(fetchMock).headers.get('authorization')).toBe(
      'Bearer at-1',
    )
  })

  it('corpo acima de 1 MB → 413 sem chamar a API', async () => {
    const response = await POST(
      appRequest('/api/backend/companies', {
        method: 'POST',
        body: 'x'.repeat(1024 * 1024 + 1),
        headers: { 'content-type': 'application/json' },
        cookies: session,
      }),
      context('companies'),
    )
    expect(response.status).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('Content-Length acima de 1 MB → 413 antes de ler o corpo', async () => {
    const response = await POST(
      appRequest('/api/backend/companies', {
        method: 'POST',
        body: '{}',
        headers: {
          'content-type': 'application/json',
          'content-length': String(5 * 1024 * 1024),
        },
        cookies: session,
      }),
      context('companies'),
    )
    expect(response.status).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('CSRF: POST de outra origem → 403 sem chamar a API', async () => {
    const response = await POST(
      appRequest('/api/backend/companies', {
        method: 'POST',
        json: { name: 'x' },
        cookies: session,
        headers: { origin: 'https://evil.test' },
      }),
      context('companies'),
    )
    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('CSRF: sem Origin, aceita Sec-Fetch-Site same-origin', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({}, { status: 201 }))
    const request = appRequest('/api/backend/companies', {
      method: 'POST',
      json: { name: 'x' },
      cookies: session,
      headers: { 'sec-fetch-site': 'same-origin' },
    })
    request.headers.delete('origin')
    const response = await POST(request, context('companies'))
    expect(response.status).toBe(201)
  })

  it('erro da API: status, corpo e Retry-After como vieram', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { code: 'rate_limited', message: 'x' },
        { status: 429, headers: { 'retry-after': '60', 'x-interno': 'y' } },
      ),
    )
    const response = await POST(
      appRequest('/api/backend/auth/password/forgot', {
        method: 'POST',
        json: { email: 'a@x.dev' },
      }),
      context('auth', 'password', 'forgot'),
    )
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('60')
    expect(response.headers.has('x-interno')).toBe(false)
  })

  it('API fora do ar → 502', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    const response = await GET(appRequest('/api/backend/me'), context('me'))
    expect(response.status).toBe(502)
  })
})
