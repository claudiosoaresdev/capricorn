// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { resetRefreshCache } from '@/lib/session/refresh'
import { appRequest, mockApiFetch, setCookies } from '@/testing/route'

import { POST } from './route'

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

describe('POST /api/session/refresh', () => {
  it('troca o refresh token e grava o par novo', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    const response = await POST(
      appRequest('/api/session/refresh', {
        method: 'POST',
        cookies: { cap_rt: 'rt-1' },
      }),
    )
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ok: true })
    expect(setCookies(response).cap_at).toMatch(/^cap_at=at-2;/)
  })

  it('recusada → 401 x-session-ended e cookies limpos', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'session_revoked' }, { status: 401 }),
    )
    const response = await POST(
      appRequest('/api/session/refresh', {
        method: 'POST',
        cookies: { cap_rt: 'rt-1' },
      }),
    )
    expect(response.status).toBe(401)
    expect(response.headers.get('x-session-ended')).toBe('session_revoked')
    expect(setCookies(response).cap_at).toMatch(/Max-Age=0/)
  })

  it('sem refresh token → 401', async () => {
    const response = await POST(
      appRequest('/api/session/refresh', { method: 'POST' }),
    )
    expect(response.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('outra origem → 403', async () => {
    const response = await POST(
      appRequest('/api/session/refresh', {
        method: 'POST',
        cookies: { cap_rt: 'rt-1' },
        headers: { origin: 'https://evil.test' },
      }),
    )
    expect(response.status).toBe(403)
  })
})
