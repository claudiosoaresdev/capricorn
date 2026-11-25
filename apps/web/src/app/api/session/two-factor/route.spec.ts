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
let fetchMock: ReturnType<typeof mockApiFetch>

beforeEach(() => {
  fetchMock = mockApiFetch()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function verify(
  json: unknown,
  cookies: Record<string, string> = { cap_mfa: 'ch-1' },
) {
  return POST(
    appRequest('/api/session/two-factor', { method: 'POST', json, cookies }),
  )
}

describe('POST /api/session/two-factor', () => {
  it('código do app + desafio do cookie → cookies da sessão e o desafio apagado', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))

    const response = await verify({
      code: '123456',
      deviceName: 'Chrome no macOS',
    })

    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/auth/2fa/verify')
    expect(JSON.parse(String(sent.body))).toEqual({
      challengeToken: 'ch-1',
      deviceName: 'Chrome no macOS',
      code: '123456',
    })
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ok: true })
    const cookies = setCookies(response)
    expect(cookies.cap_at).toMatch(/^cap_at=at-1;/)
    expect(cookies.cap_rt).toMatch(/^cap_rt=rt-1;/)
    expect(cookies.cap_mfa).toMatch(
      /^cap_mfa=; Path=\/api\/session;.*Max-Age=0/,
    )
  })

  it('código de recuperação vai como recoveryCode', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    await verify({ recoveryCode: 'k7qm-2x9d', deviceName: 'X' })
    expect(JSON.parse(String(sentToApi(fetchMock).body))).toEqual({
      challengeToken: 'ch-1',
      deviceName: 'X',
      recoveryCode: 'k7qm-2x9d',
    })
  })

  it('sem desafio no cookie → 401 invalid_token sem chamar a API', async () => {
    const response = await verify({ code: '123456' }, {})
    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toMatchObject({
      code: 'invalid_token',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('código errado mantém o desafio', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'invalid_code', message: 'x' }, { status: 401 }),
    )
    const response = await verify({ code: '000000' })
    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toMatchObject({
      code: 'invalid_code',
    })
    expect(setCookies(response).cap_mfa).toBeUndefined()
  })

  it('desafio vencido (invalid_token) apaga o cookie do desafio', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'invalid_token', message: 'x' }, { status: 401 }),
    )
    const response = await verify({ code: '000000' })
    expect(response.status).toBe(401)
    expect(setCookies(response).cap_mfa).toMatch(/Max-Age=0/)
  })

  it('outra origem → 403', async () => {
    const response = await POST(
      appRequest('/api/session/two-factor', {
        method: 'POST',
        json: { code: '123456' },
        cookies: { cap_mfa: 'ch-1' },
        headers: { origin: 'https://evil.test' },
      }),
    )
    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
