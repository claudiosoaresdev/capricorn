import { getCsrfToken, getSession } from 'next-auth/react'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { accessToken, renewAccessToken, resetAccessToken } from './access-token'
import { setSessionEndedHandler } from './session-ended'

vi.mock('next-auth/react', () => ({
  getSession: vi.fn(),
  getCsrfToken: vi.fn(),
}))
const session = vi.mocked(getSession)
const csrf = vi.mocked(getCsrfToken)

const later = () => Date.now() + 10 * 60_000

beforeEach(() => {
  resetAccessToken()
  session.mockReset()
  csrf.mockReset()
})
afterEach(() => {
  vi.unstubAllGlobals()
  setSessionEndedHandler(null)
})

describe('accessToken', () => {
  it('lê a sessão do next-auth uma vez e guarda', async () => {
    session.mockResolvedValue({
      expires: '',
      accessToken: 'at-1',
      expiresAt: later(),
    })
    expect(await accessToken()).toBe('at-1')
    expect(await accessToken()).toBe('at-1')
    expect(session).toHaveBeenCalledTimes(1)
  })

  it('perto de vencer pede a sessão de novo (o servidor renova)', async () => {
    session
      .mockResolvedValueOnce({
        expires: '',
        accessToken: 'at-1',
        expiresAt: Date.now() + 5_000,
      })
      .mockResolvedValueOnce({
        expires: '',
        accessToken: 'at-2',
        expiresAt: later(),
      })
    expect(await accessToken()).toBe('at-2')
  })

  it('sem sessão (ou falha ao buscar) → null', async () => {
    session.mockResolvedValueOnce(null)
    expect(await accessToken()).toBeNull()
    resetAccessToken()
    session.mockRejectedValueOnce(new Error('rede'))
    expect(await accessToken()).toBeNull()
  })

  it('sessão com error → avisa que acabou e devolve null', async () => {
    const handler = vi.fn()
    setSessionEndedHandler(handler)
    session.mockResolvedValueOnce({ expires: '', error: 'refresh_reuse' })
    expect(await accessToken()).toBeNull()
    expect(handler).toHaveBeenCalledWith('refresh_reuse')
  })
})

describe('renewAccessToken', () => {
  it('POST /auth/session com refresh: true e o CSRF; pedidos juntos dividem a troca', async () => {
    csrf.mockResolvedValue('csrf-1')
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ expires: '', accessToken: 'at-9', expiresAt: later() }),
      )
    vi.stubGlobal('fetch', fetchMock)

    const [a, b] = await Promise.all([renewAccessToken(), renewAccessToken()])

    expect(a).toBe('at-9')
    expect(b).toBe('at-9')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/auth/session')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(init?.body as string)).toEqual({
      csrfToken: 'csrf-1',
      data: { refresh: true },
    })
    // o access novo fica guardado
    expect(await accessToken()).toBe('at-9')
    expect(session).not.toHaveBeenCalled()
  })

  it('resposta de erro → null', async () => {
    csrf.mockResolvedValue('csrf-1')
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(null, { status: 400 })),
    )
    expect(await renewAccessToken()).toBeNull()
  })
})
