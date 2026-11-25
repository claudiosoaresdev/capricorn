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

const PATH = '/api/session/invite/accept'
const pair = {
  accessToken: 'at-new',
  refreshToken: 'rt-new',
  sessionId: 'sid',
  expiresIn: 900,
}
const newAccount = {
  token: 'convite-1',
  name: 'Carla Dias',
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

describe('POST /api/session/invite/accept — com sessão', () => {
  it('manda só o token com o Bearer do cookie e devolve { membershipId }', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ membershipId: 'm-1' }))

    const response = await POST(
      appRequest(PATH, {
        method: 'POST',
        json: { token: 'convite-1' },
        cookies: { cap_at: 'at-0', cap_rt: 'rt-0' },
      }),
    )

    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/invites/accept')
    expect(sent.method).toBe('POST')
    expect(sent.headers.get('authorization')).toBe('Bearer at-0')
    expect(JSON.parse(String(sent.body))).toEqual({ token: 'convite-1' })
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ membershipId: 'm-1' })
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it.each([
    [422, 'invite_email_mismatch'],
    [409, 'already_member'],
  ])('%i %s passa como veio', async (status, code) => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code, message: 'x' }, { status }),
    )
    const response = await POST(
      appRequest(PATH, {
        method: 'POST',
        json: { token: 'convite-1' },
        cookies: { cap_at: 'at-0', cap_rt: 'rt-0' },
      }),
    )
    expect(response.status).toBe(status)
    await expect(response.json()).resolves.toMatchObject({ code })
  })

  it('sem access (só refresh): renova antes e grava o par novo', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(pair))
      .mockResolvedValueOnce(Response.json({ membershipId: 'm-1' }))

    const response = await POST(
      appRequest(PATH, {
        method: 'POST',
        json: { token: 'convite-1' },
        cookies: { cap_rt: 'rt-0' },
      }),
    )

    expect(sentToApi(fetchMock, 0).url).toBe(
      'http://api.test:3333/auth/refresh',
    )
    expect(sentToApi(fetchMock, 1).headers.get('authorization')).toBe(
      'Bearer at-new',
    )
    expect(response.status).toBe(200)
    expect(setCookies(response).cap_at).toMatch(/^cap_at=at-new;/)
  })

  it('convite inválido (401 invalid_token) não encerra a sessão', async () => {
    const invalid = () =>
      Response.json(
        { code: 'invalid_token', message: 'Convite inválido ou expirado.' },
        { status: 401 },
      )
    // o 401 é ambíguo (bearer ou convite): renova uma vez e repete
    fetchMock
      .mockResolvedValueOnce(invalid())
      .mockResolvedValueOnce(Response.json(pair))
      .mockResolvedValueOnce(invalid())

    const response = await POST(
      appRequest(PATH, {
        method: 'POST',
        json: { token: 'convite-1' },
        cookies: { cap_at: 'at-0', cap_rt: 'rt-0' },
      }),
    )

    expect(response.status).toBe(401)
    expect(response.headers.has('x-session-ended')).toBe(false)
    await expect(response.json()).resolves.toMatchObject({
      code: 'invalid_token',
    })
    expect(setCookies(response).cap_rt).toMatch(/^cap_rt=rt-new;/)
  })

  it('sem nome/senha e sem cookies → sessão acabou (401 + x-session-ended), sem chamar a API', async () => {
    const response = await POST(
      appRequest(PATH, { method: 'POST', json: { token: 'convite-1' } }),
    )
    expect(response.status).toBe(401)
    expect(response.headers.get('x-session-ended')).toBe('invalid_token')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('renovação recusada → 401 com x-session-ended e cookies limpos', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'refresh_reuse' }, { status: 401 }),
    )
    const response = await POST(
      appRequest(PATH, {
        method: 'POST',
        json: { token: 'convite-1' },
        cookies: { cap_rt: 'rt-0' },
      }),
    )
    expect(response.status).toBe(401)
    expect(response.headers.get('x-session-ended')).toBe('refresh_reuse')
    expect(setCookies(response).cap_rt).toMatch(/^cap_rt=;.*Max-Age=0/)
  })
})

describe('POST /api/session/invite/accept — conta nova', () => {
  it('cria a conta sem Bearer; tokens viram cookies e só { membershipId } volta', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ membershipId: 'm-2', tokens: pair }),
    )

    const response = await POST(
      appRequest(PATH, {
        method: 'POST',
        json: { ...newAccount, deviceName: ' Chrome no macOS ' },
        // cookie velho não vira Bearer: quem manda nome e senha cria conta
        cookies: { cap_at: 'at-0' },
      }),
    )

    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/invites/accept')
    expect(sent.headers.has('authorization')).toBe(false)
    expect(JSON.parse(String(sent.body))).toEqual({
      ...newAccount,
      deviceName: 'Chrome no macOS',
    })
    expect(response.status).toBe(200)
    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ membershipId: 'm-2' })
    expect(text).not.toContain('at-new')
    expect(text).not.toContain('rt-new')
    const cookies = setCookies(response)
    expect(cookies.cap_at).toMatch(/^cap_at=at-new;.*HttpOnly/)
    expect(cookies.cap_rt).toMatch(/^cap_rt=rt-new;.*HttpOnly/)
  })

  it('conta nova com 200 sem par de tokens válido → 502, não um sucesso sem sessão', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ membershipId: 'm-2', tokens: { accessToken: 'x' } }),
    )
    const response = await POST(
      appRequest(PATH, { method: 'POST', json: newAccount }),
    )
    expect(response.status).toBe(502)
    const text = await response.text()
    expect(text).not.toContain('m-2')
    expect(text).not.toContain('"x"')
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it('sem deviceName: deriva do User-Agent', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ membershipId: 'm-2', tokens: pair }),
    )
    await POST(
      appRequest(PATH, {
        method: 'POST',
        json: newAccount,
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

  it('403 forbidden (já existe conta com o e-mail) passa como veio', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          code: 'forbidden',
          message:
            'Já existe uma conta com este e-mail. Entre para aceitar o convite.',
        },
        { status: 403 },
      ),
    )
    const response = await POST(
      appRequest(PATH, { method: 'POST', json: newAccount }),
    )
    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toMatchObject({ code: 'forbidden' })
    expect(response.headers.getSetCookie()).toEqual([])
  })
})

describe('POST /api/session/invite/accept — pedido inválido', () => {
  it('outra origem → 403 sem chamar a API', async () => {
    const response = await POST(
      appRequest(PATH, {
        method: 'POST',
        json: newAccount,
        headers: { origin: 'https://evil.test' },
      }),
    )
    expect(response.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['não é JSON', { body: 'x' }],
    ['sem token', { json: { name: 'Carla', password: 'senha-forte-12' } }],
    ['só nome, sem senha', { json: { token: 't', name: 'Carla' } }],
  ])('%s → 422 sem chamar a API', async (_, body) => {
    const response = await POST(appRequest(PATH, { method: 'POST', ...body }))
    expect(response.status).toBe(422)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('API fora do ar → 502', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    const response = await POST(
      appRequest(PATH, { method: 'POST', json: newAccount }),
    )
    expect(response.status).toBe(502)
  })
})
