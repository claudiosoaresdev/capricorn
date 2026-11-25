// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetRefreshCache } from '@/lib/session/refresh'
import {
  appRequest,
  mockApiFetch,
  sentToApi,
  setCookies,
} from '@/testing/route'

import { POST } from './route'

const pair = {
  accessToken: 'at-1',
  refreshToken: 'rt-1',
  sessionId: 'sid',
  expiresIn: 900,
}
const credentials = {
  email: 'ana@capricornlabs.dev',
  password: 'senha-forte-12',
}
let fetchMock: ReturnType<typeof mockApiFetch>

beforeEach(() => {
  fetchMock = mockApiFetch()
  resetRefreshCache()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('POST /api/session/login', () => {
  it('par de tokens → cookies httpOnly e { ok: true } (tokens não vão ao navegador)', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))

    const response = await POST(
      appRequest('/api/session/login', {
        method: 'POST',
        json: { ...credentials, deviceName: '  Chrome no macOS  ' },
      }),
    )

    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/auth/login')
    expect(sent.method).toBe('POST')
    expect(JSON.parse(String(sent.body))).toEqual({
      ...credentials,
      deviceName: 'Chrome no macOS',
    })
    expect(response.status).toBe(200)
    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ ok: true })
    expect(text).not.toContain('at-1')
    const cookies = setCookies(response)
    expect(cookies.cap_at).toMatch(/^cap_at=at-1;.*HttpOnly/)
    expect(cookies.cap_rt).toMatch(/^cap_rt=rt-1;.*HttpOnly/)
  })

  it('sem deviceName: deriva do User-Agent', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    await POST(
      appRequest('/api/session/login', {
        method: 'POST',
        json: credentials,
        headers: {
          'user-agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Gecko/20100101 Firefox/133.0',
        },
      }),
    )
    expect(JSON.parse(String(sentToApi(fetchMock).body)).deviceName).toBe(
      'Firefox no Windows',
    )
  })

  it('duas etapas → desafio só no cookie cap_mfa; o navegador recebe { mfaRequired }', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        mfaRequired: true,
        challengeToken: 'ch-1',
        expiresIn: 300,
      }),
    )

    const response = await POST(
      appRequest('/api/session/login', { method: 'POST', json: credentials }),
    )

    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ mfaRequired: true, expiresIn: 300 })
    expect(text).not.toContain('ch-1')
    const cookies = setCookies(response)
    expect(cookies.cap_mfa).toMatch(
      /^cap_mfa=ch-1; Path=\/api\/session;.*Max-Age=300;.*HttpOnly/,
    )
    expect(cookies.cap_at).toBeUndefined()
  })

  it('erro da API passa como veio (status, corpo e Retry-After)', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { code: 'rate_limited', message: 'Muitas tentativas.' },
        { status: 429, headers: { 'retry-after': '720' } },
      ),
    )

    const response = await POST(
      appRequest('/api/session/login', { method: 'POST', json: credentials }),
    )

    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('720')
    await expect(response.json()).resolves.toMatchObject({
      code: 'rate_limited',
    })
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it('outra origem → 403 sem chamar a API', async () => {
    const response = await POST(
      appRequest('/api/session/login', {
        method: 'POST',
        json: credentials,
        headers: { origin: 'https://evil.test' },
      }),
    )
    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('corpo inválido → 422 sem chamar a API', async () => {
    const response = await POST(
      appRequest('/api/session/login', { method: 'POST', body: 'não é json' }),
    )
    expect(response.status).toBe(422)
    await expect(response.json()).resolves.toMatchObject({
      code: 'invalid_request',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('API fora do ar → 502', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    const response = await POST(
      appRequest('/api/session/login', { method: 'POST', json: credentials }),
    )
    expect(response.status).toBe(502)
  })
})
