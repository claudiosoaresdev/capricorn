// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockApiFetch, sentToApi } from '@/testing/api-fetch'

import { refreshTokens, resetRefreshCache } from './refresh'

const pair = {
  accessToken: 'at-2',
  refreshToken: 'rt-2',
  sessionId: 'sid',
  expiresIn: 900,
}
let fetchMock: ReturnType<typeof mockApiFetch>

beforeEach(() => {
  resetRefreshCache()
  fetchMock = mockApiFetch()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('refreshTokens', () => {
  it('POST /auth/refresh e devolve o par novo', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    expect(await refreshTokens('rt-1')).toEqual({ ok: true, pair })
    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/auth/refresh')
    expect(sent.body).toEqual({ refreshToken: 'rt-1' })
  })

  it('pedidos juntos com o mesmo token dividem uma troca; por 10 s o par se repete', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValue(Response.json(pair))
    const [a, b] = await Promise.all([
      refreshTokens('rt-1'),
      refreshTokens('rt-1'),
    ])
    expect(a).toEqual(b)
    expect(await refreshTokens('rt-1')).toEqual(a)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(10_001)
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    await refreshTokens('rt-1')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('recusa da API é definitiva, com o código', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'refresh_reuse' }, { status: 401 }),
    )
    expect(await refreshTokens('rt-1')).toEqual({
      ok: false,
      code: 'refresh_reuse',
      definitive: true,
    })
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }))
    expect(await refreshTokens('rt-1')).toMatchObject({
      code: 'invalid_token',
      definitive: true,
    })
  })

  it('5xx ou API fora não encerram a sessão (e não ficam guardados)', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }))
    expect(await refreshTokens('rt-1')).toEqual({
      ok: false,
      code: 'unavailable',
      definitive: false,
    })
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect(await refreshTokens('rt-1')).toEqual({
      ok: false,
      code: 'unavailable',
      definitive: false,
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
