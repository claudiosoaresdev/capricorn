import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it } from 'vitest'

import { shouldRetry } from './query-client'

function withStatus(status: number): AxiosError {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('x', undefined, config, undefined, {
    status,
    statusText: '',
    headers: {},
    config,
    data: null,
  })
}

describe('shouldRetry', () => {
  it('não repete 4xx', () => {
    expect(shouldRetry(0, withStatus(401))).toBe(false)
    expect(shouldRetry(0, withStatus(422))).toBe(false)
  })

  it('repete 5xx e falha de rede até 2 vezes', () => {
    expect(shouldRetry(0, withStatus(503))).toBe(true)
    expect(shouldRetry(1, new AxiosError('Network Error'))).toBe(true)
    expect(shouldRetry(2, withStatus(503))).toBe(false)
  })
})
