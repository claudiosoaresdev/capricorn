import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'

import {
  apiErrorCodes,
  apiErrorMessage,
  errorCodeOf,
  errorMessageKey,
  retryAfterSeconds,
  SignInError,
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

describe('SignInError', () => {
  it('código da API, falha de rede ou desconhecido; e o Retry-After', () => {
    expect(errorCodeOf(new SignInError('invalid_token'))).toBe('invalid_token')
    expect(errorCodeOf(new SignInError('network'))).toBe('network')
    expect(errorCodeOf(new SignInError('outro'))).toBe('unknown')
    expect(retryAfterSeconds(new SignInError('rate_limited', 30))).toBe(30)
  })
})

describe('códigos da contratação', () => {
  it('squad_required, name_taken e squad_name_taken são da API', () => {
    for (const code of ['squad_required', 'name_taken', 'squad_name_taken']) {
      expect(errorCodeOf(responseError(409, { code }))).toBe(code)
    }
  })
})

describe('apiErrorMessage', () => {
  it('a mensagem que a API mandou, em pt-BR', () => {
    expect(
      apiErrorMessage(
        responseError(402, {
          code: 'spending_limit_reached',
          message: 'Os agentes pararam.',
        }),
      ),
    ).toBe('Os agentes pararam.')
  })

  it('sem mensagem, mensagem vazia ou outro erro: undefined', () => {
    expect(apiErrorMessage(responseError(402, { code: 'x' }))).toBeUndefined()
    expect(apiErrorMessage(responseError(402, { message: '' }))).toBeUndefined()
    expect(apiErrorMessage(responseError(402, null))).toBeUndefined()
    expect(apiErrorMessage(new Error('falhou'))).toBeUndefined()
  })

  it('limite do mês: códigos da API', () => {
    for (const code of ['limit_above_company', 'spending_limit_reached']) {
      expect(errorCodeOf(responseError(402, { code }))).toBe(code)
    }
  })
})
