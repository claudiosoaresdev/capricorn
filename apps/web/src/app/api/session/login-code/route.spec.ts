// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
const input = { email: 'ana@capricornlabs.dev', code: '482913' }
let fetchMock: ReturnType<typeof mockApiFetch>

beforeEach(() => {
  fetchMock = mockApiFetch()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('POST /api/session/login-code', () => {
  it('código certo → cookies httpOnly e { ok: true } (tokens não vão ao navegador)', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))

    const response = await POST(
      appRequest('/api/session/login-code', {
        method: 'POST',
        json: { ...input, deviceName: ' Chrome no macOS ' },
      }),
    )

    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/auth/login/code/verify')
    expect(sent.method).toBe('POST')
    expect(JSON.parse(String(sent.body))).toEqual({
      ...input,
      deviceName: 'Chrome no macOS',
    })
    expect(response.status).toBe(200)
    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ ok: true })
    expect(text).not.toContain('at-1')
    const cookies = setCookies(response)
    expect(cookies.cap_at).toMatch(/^cap_at=at-1;.*HttpOnly/)
    expect(cookies.cap_rt).toMatch(/^cap_rt=rt-1;.*HttpOnly/)
    expect(cookies.cap_mfa).toMatch(/^cap_mfa=;.*Max-Age=0/)
  })

  it('sem deviceName: deriva do User-Agent', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    await POST(
      appRequest('/api/session/login-code', {
        method: 'POST',
        json: input,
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

  it('duas etapas → desafio só no cookie cap_mfa (o mesmo da rota two-factor)', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        mfaRequired: true,
        challengeToken: 'ch-1',
        expiresIn: 300,
      }),
    )

    const response = await POST(
      appRequest('/api/session/login-code', { method: 'POST', json: input }),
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

  it('invalid_code passa como veio, sem cookies', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { code: 'invalid_code', message: 'Código inválido ou expirado.' },
        { status: 401 },
      ),
    )

    const response = await POST(
      appRequest('/api/session/login-code', { method: 'POST', json: input }),
    )

    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toMatchObject({
      code: 'invalid_code',
    })
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it('429 repassa o Retry-After', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { code: 'rate_limited', message: 'Muitas tentativas.' },
        { status: 429, headers: { 'retry-after': '600' } },
      ),
    )
    const response = await POST(
      appRequest('/api/session/login-code', { method: 'POST', json: input }),
    )
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('600')
  })

  it('outra origem → 403 sem chamar a API', async () => {
    const response = await POST(
      appRequest('/api/session/login-code', {
        method: 'POST',
        json: input,
        headers: { origin: 'https://evil.test' },
      }),
    )
    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['não é JSON', { body: 'x' }],
    ['sem código', { json: { email: input.email } }],
    ['sem e-mail', { json: { code: input.code } }],
  ])('corpo inválido (%s) → 422 sem chamar a API', async (_, body) => {
    const response = await POST(
      appRequest('/api/session/login-code', { method: 'POST', ...body }),
    )
    expect(response.status).toBe(422)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('API fora do ar → 502', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    const response = await POST(
      appRequest('/api/session/login-code', { method: 'POST', json: input }),
    )
    expect(response.status).toBe(502)
  })
})
