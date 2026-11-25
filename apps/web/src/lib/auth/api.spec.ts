// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockApiFetch, sentToApi } from '@/testing/api-fetch'

import { apiErrorCode, ApiUnreachableError, callApi } from './api'

let fetchMock: ReturnType<typeof mockApiFetch>
beforeEach(() => {
  fetchMock = mockApiFetch()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('callApi', () => {
  it('JSON com Bearer; do navegador só idioma, UA e o IP confiável', async () => {
    vi.stubEnv('TRUSTED_IP_HEADER', 'x-real-ip')
    fetchMock.mockResolvedValueOnce(Response.json({ ok: 1 }))
    const incoming = new Headers({
      'accept-language': 'pt-BR',
      'user-agent': 'UA',
      cookie: 'segredo=1',
      'x-real-ip': '203.0.113.9',
      'x-forwarded-for': '1.1.1.1',
    })

    const reply = await callApi('/auth/login', {
      method: 'POST',
      json: { a: 1 },
      accessToken: 'at',
      incoming,
    })

    expect(reply).toEqual({ status: 200, data: { ok: 1 }, retryAfter: null })
    const sent = sentToApi(fetchMock)
    expect(sent.url).toBe('http://api.test:3333/auth/login')
    expect(sent.method).toBe('POST')
    expect(sent.body).toEqual({ a: 1 })
    expect(sent.headers.get('authorization')).toBe('Bearer at')
    expect(sent.headers.get('content-type')).toBe('application/json')
    expect(sent.headers.get('accept-language')).toBe('pt-BR')
    expect(sent.headers.get('user-agent')).toBe('UA')
    expect(sent.headers.get('x-forwarded-for')).toBe('203.0.113.9')
    expect(sent.headers.get('cookie')).toBeNull()
  })

  it('GET sem corpo nem cabeçalhos do navegador', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    expect(await callApi('/me')).toEqual({
      status: 204,
      data: null,
      retryAfter: null,
    })
    const sent = sentToApi(fetchMock)
    expect(sent.method).toBe('GET')
    expect(sent.headers.get('x-forwarded-for')).toBeNull()
  })

  it('429 traz o Retry-After; corpo que não é JSON vira null', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('devagar', {
        status: 429,
        headers: { 'retry-after': '30' },
      }),
    )
    expect(await callApi('/x')).toEqual({
      status: 429,
      data: null,
      retryAfter: 30,
    })
    fetchMock.mockResolvedValueOnce(
      new Response('', { status: 429, headers: { 'retry-after': 'x' } }),
    )
    expect((await callApi('/x')).retryAfter).toBeNull()
  })

  it('rede fora → ApiUnreachableError', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(callApi('/me')).rejects.toBeInstanceOf(ApiUnreachableError)
  })
})

describe('apiErrorCode', () => {
  it('code string do corpo, ou undefined', () => {
    const reply = (data: unknown) => ({ status: 400, data, retryAfter: null })
    expect(apiErrorCode(reply({ code: 'x' }))).toBe('x')
    expect(apiErrorCode(reply({ code: 1 }))).toBeUndefined()
    expect(apiErrorCode(reply(null))).toBeUndefined()
  })
})
