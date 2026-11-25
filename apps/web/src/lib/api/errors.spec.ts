import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'

import { apiErrorCodes, errorCodeOf, errorMessageKey } from './errors'

function responseError(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('falhou', undefined, config, undefined, {
    status,
    statusText: '',
    headers: {},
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
