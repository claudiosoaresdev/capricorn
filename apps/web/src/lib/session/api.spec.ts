// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { apiData, apiErrorCode, ApiUnreachableError, callApi } from './api'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('API_URL', 'http://api.test:3333')
  vi.stubEnv('TRUSTED_IP_HEADER', '')
  vi.stubEnv('TRUSTED_PROXY_HOPS', '')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function sentRequest() {
  const [url, init] = fetchMock.mock.calls[0]!
  return { url: String(url), init: init!, headers: new Headers(init!.headers) }
}

describe('callApi', () => {
  it('JSON, bearer e só os cabeçalhos permitidos do navegador', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ ok: 1 }, { status: 200 }))
    const incoming = new Headers({
      cookie: 'cap_at=segredo; cap_rt=segredo',
      'user-agent': 'UA/1',
      'accept-language': 'pt-BR',
      'x-forwarded-for': '6.6.6.6',
      'x-real-ip': '6.6.6.6',
      host: 'localhost:3000',
    })

    const result = await callApi('/auth/logout', {
      method: 'POST',
      incoming,
      accessToken: 'at-1',
      json: { a: 1 },
    })

    const { url, init, headers } = sentRequest()
    expect(url).toBe('http://api.test:3333/auth/logout')
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"a":1}')
    expect(headers.get('authorization')).toBe('Bearer at-1')
    expect(headers.get('content-type')).toBe('application/json')
    expect(headers.get('user-agent')).toBe('UA/1')
    expect(headers.get('accept-language')).toBe('pt-BR')
    expect(headers.has('cookie')).toBe(false)
    expect(headers.has('x-forwarded-for')).toBe(false)
    expect(headers.has('x-real-ip')).toBe(false)
    expect(headers.has('host')).toBe(false)
    expect(result.status).toBe(200)
    expect(apiData(result)).toEqual({ ok: 1 })
  })

  it('repassa o IP do cliente só da fonte confiável', async () => {
    vi.stubEnv('TRUSTED_PROXY_HOPS', '1')
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))

    await callApi('/me', {
      incoming: new Headers({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7' }),
    })

    expect(sentRequest().headers.get('x-forwarded-for')).toBe('203.0.113.7')
  })

  it('corpo cru com o content-type original', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    const body = new TextEncoder().encode('{"x":1}')

    await callApi('/companies', {
      method: 'POST',
      incoming: new Headers(),
      body,
      contentType: 'application/json; charset=utf-8',
    })

    const { init, headers } = sentRequest()
    expect(init.body).toBe(body)
    expect(headers.get('content-type')).toBe('application/json; charset=utf-8')
  })

  it('código de erro da resposta', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: 'invalid_token', message: 'x' }, { status: 401 }),
    )
    const result = await callApi('/me', { incoming: new Headers() })
    expect(apiErrorCode(result)).toBe('invalid_token')
  })

  it('corpo vazio ou não JSON: dados nulos', async () => {
    fetchMock.mockResolvedValueOnce(new Response('oops', { status: 502 }))
    const result = await callApi('/me', { incoming: new Headers() })
    expect(apiData(result)).toBeNull()
    expect(apiErrorCode(result)).toBeUndefined()
  })

  it('API fora do ar → ApiUnreachableError', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(callApi('/me', { incoming: new Headers() })).rejects.toThrow(
      ApiUnreachableError,
    )
  })
})
