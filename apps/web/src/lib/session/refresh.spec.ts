// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { refreshSession, resetRefreshCache } from './refresh'

const fetchMock = vi.fn<typeof fetch>()
const pair = {
  accessToken: 'at-2',
  refreshToken: 'rt-2',
  sessionId: 'sid',
  expiresIn: 900,
}

beforeEach(() => {
  fetchMock.mockReset()
  resetRefreshCache()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('API_URL', 'http://api.test:3333')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('refreshSession', () => {
  it('POST /auth/refresh com o refresh token → novo par', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(pair))

    await expect(refreshSession('rt-1', new Headers())).resolves.toEqual({
      ok: true,
      pair,
    })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toBe('http://api.test:3333/auth/refresh')
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe('{"refreshToken":"rt-1"}')
  })

  it.each([
    'refresh_reuse',
    'session_expired',
    'session_revoked',
    'invalid_token',
  ])('401 %s é definitivo', async (code) => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code, message: 'x' }, { status: 401 }),
    )
    await expect(refreshSession('rt-1', new Headers())).resolves.toEqual({
      ok: false,
      code,
      definitive: true,
    })
  })

  it('5xx ou API fora do ar não é definitivo (mantém os cookies)', async () => {
    fetchMock.mockResolvedValueOnce(new Response('x', { status: 503 }))
    await expect(refreshSession('rt-1', new Headers())).resolves.toMatchObject({
      ok: false,
      definitive: false,
    })

    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(refreshSession('rt-9', new Headers())).resolves.toMatchObject({
      ok: false,
      definitive: false,
    })
  })

  it('pedidos simultâneos com o mesmo refresh token fazem uma só troca', async () => {
    let resolve!: (response: Response) => void
    fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)))

    const all = Promise.all([
      refreshSession('rt-1', new Headers()),
      refreshSession('rt-1', new Headers()),
      refreshSession('rt-1', new Headers()),
    ])
    resolve(Response.json(pair))
    const results = await all

    expect(fetchMock).toHaveBeenCalledTimes(1)
    for (const result of results) expect(result).toEqual({ ok: true, pair })
  })

  it('logo depois da troca ainda devolve o mesmo par; depois de 10 s troca de novo', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    await refreshSession('rt-1', new Headers())

    vi.advanceTimersByTime(5_000)
    await expect(refreshSession('rt-1', new Headers())).resolves.toEqual({
      ok: true,
      pair,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(6_000)
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'refresh_reuse' }, { status: 401 }),
    )
    await expect(refreshSession('rt-1', new Headers())).resolves.toMatchObject({
      ok: false,
      code: 'refresh_reuse',
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('falha não fica guardada', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    await refreshSession('rt-1', new Headers())
    fetchMock.mockResolvedValueOnce(Response.json(pair))
    await expect(refreshSession('rt-1', new Headers())).resolves.toEqual({
      ok: true,
      pair,
    })
  })

  it('tokens diferentes não se misturam', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(pair))
      .mockResolvedValueOnce(Response.json({ ...pair, accessToken: 'at-3' }))
    await refreshSession('rt-1', new Headers())
    await expect(refreshSession('rt-x', new Headers())).resolves.toMatchObject({
      pair: { accessToken: 'at-3' },
    })
  })
})
