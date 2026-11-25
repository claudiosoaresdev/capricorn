import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'

import {
  apiErrorCodes,
  errorCodeOf,
  errorMessageKey,
  retryAfterSeconds,
} from './errors'

function responseError(
  status: number,
  data: unknown,
  headers: Record<string, string> = {},
): AxiosError {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('falhou', undefined, config, undefined, {
    status,
    statusText: '',
    headers,
    config,
    data,
  })
}

describe('errorCodeOf', () => {
  it.each(apiErrorCodes)('devolve o código %s vindo da API', (code) => {
    expect(errorCodeOf(responseError(400, { code, message: 'x' }))).toBe(code)
  })

  it('sem resposta é falha de rede', () => {
    expect(errorCodeOf(new AxiosError('Network Error', 'ERR_NETWORK'))).toBe(
      'network',
    )
  })

  it('429 sem código conhecido vira rate_limited', () => {
    expect(errorCodeOf(responseError(429, 'Too Many Requests'))).toBe(
      'rate_limited',
    )
  })

  it('502/503/504 (API fora do ar atrás de um proxy) é falha de rede', () => {
    expect(errorCodeOf(responseError(502, { code: 'unavailable' }))).toBe(
      'network',
    )
    expect(errorCodeOf(responseError(504, null))).toBe('network')
  })

  it('código desconhecido, corpo vazio ou erro comum viram unknown', () => {
    expect(errorCodeOf(responseError(500, { code: 'nada' }))).toBe('unknown')
    expect(errorCodeOf(responseError(500, null))).toBe('unknown')
    expect(errorCodeOf(new Error('boom'))).toBe('unknown')
  })
})

describe('errorMessageKey', () => {
  it('aponta para common.errors.<código>', () => {
    expect(
      errorMessageKey(responseError(401, { code: 'invalid_credentials' })),
    ).toBe('errors.invalid_credentials')
  })
})

describe('retryAfterSeconds', () => {
  it('lê o Retry-After em segundos', () => {
    expect(
      retryAfterSeconds(
        responseError(429, { code: 'rate_limited' }, { 'retry-after': '720' }),
      ),
    ).toBe(720)
  })

  it('sem cabeçalho, inválido ou outro erro: null', () => {
    expect(retryAfterSeconds(responseError(429, {}))).toBeNull()
    expect(
      retryAfterSeconds(responseError(429, {}, { 'retry-after': 'logo' })),
    ).toBeNull()
    expect(retryAfterSeconds(new Error('x'))).toBeNull()
  })
})
