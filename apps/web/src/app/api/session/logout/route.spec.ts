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

let fetchMock: ReturnType<typeof mockApiFetch>

beforeEach(() => {
  fetchMock = mockApiFetch()
  resetRefreshCache()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('POST /api/session/logout', () => {
  it('encerra na API com o bearer e limpa os cookies', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))

    const response = await POST(
      appRequest('/api/session/logout', {
        method: 'POST',
        cookies: { cap_at: 'at-1', cap_rt: 'rt-1' },
      }),
    )

    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/auth/logout')
    expect(sent.method).toBe('POST')
    expect(sent.headers.get('authorization')).toBe('Bearer at-1')
    expect(response.status).toBe(204)
    const cookies = setCookies(response)
    expect(cookies.cap_at).toMatch(/Max-Age=0/)
    expect(cookies.cap_rt).toMatch(/Max-Age=0/)
  })

  it('limpa os cookies mesmo se a API falhar ou estiver fora do ar', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    const response = await POST(
      appRequest('/api/session/logout', {
        method: 'POST',
        cookies: { cap_at: 'at-1', cap_rt: 'rt-1' },
      }),
    )
    expect(response.status).toBe(204)
    expect(setCookies(response).cap_rt).toMatch(/Max-Age=0/)
  })

  it('sem sessão: só limpa', async () => {
    const response = await POST(
      appRequest('/api/session/logout', { method: 'POST' }),
    )
    expect(response.status).toBe(204)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('outra origem → 403 e nada muda', async () => {
    const response = await POST(
      appRequest('/api/session/logout', {
        method: 'POST',
        cookies: { cap_at: 'at-1', cap_rt: 'rt-1' },
        headers: { origin: 'https://evil.test' },
      }),
    )
    expect(response.status).toBe(403)
    expect(response.headers.getSetCookie()).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
