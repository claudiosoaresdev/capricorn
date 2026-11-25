// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetRefreshCache } from '@/lib/session/refresh'
import {
  appRequest,
  mockApiFetch,
  sentToApi,
  setCookies,
} from '@/testing/route'

import { GET } from './route'

const me = {
  user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified: true },
  companies: [],
}
const pair = {
  accessToken: 'at-2',
  refreshToken: 'rt-2',
  sessionId: 'sid',
  expiresIn: 900,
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

describe('GET /api/session', () => {
  it('devolve /me com o bearer do cookie', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(me))
    const response = await GET(
      appRequest('/api/session', {
        cookies: { cap_at: 'at-1', cap_rt: 'rt-1' },
      }),
    )
    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/me')
    expect(sent.headers.get('authorization')).toBe('Bearer at-1')
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual(me)
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('access vencido: renova, grava os cookies novos e repete', async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json({ code: 'invalid_token' }, { status: 401 }),
      )
      .mockResolvedValueOnce(Response.json(pair))
      .mockResolvedValueOnce(Response.json(me))

    const response = await GET(
      appRequest('/api/session', {
        cookies: { cap_at: 'at-1', cap_rt: 'rt-1' },
      }),
    )

    expect(sentToApi(fetchMock, 1).url).toBe(
      'http://api.test:3333/auth/refresh',
    )
    expect(sentToApi(fetchMock, 2).headers.get('authorization')).toBe(
      'Bearer at-2',
    )
    expect(response.status).toBe(200)
    expect(setCookies(response).cap_rt).toMatch(/^cap_rt=rt-2;/)
  })

  it('renovação recusada → 401 com x-session-ended e cookies limpos', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'refresh_reuse' }, { status: 401 }),
    )
    const response = await GET(
      appRequest('/api/session', { cookies: { cap_rt: 'rt-1' } }),
    )
    expect(response.status).toBe(401)
    expect(response.headers.get('x-session-ended')).toBe('refresh_reuse')
    await expect(response.json()).resolves.toMatchObject({
      code: 'refresh_reuse',
    })
    expect(setCookies(response).cap_rt).toMatch(/Max-Age=0/)
  })

  it('sem cookies → 401 sem chamar a API', async () => {
    const response = await GET(appRequest('/api/session'))
    expect(response.status).toBe(401)
    expect(response.headers.has('x-session-ended')).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
