import { describe, expect, it } from 'vitest'

import { backendRequestHeaders } from './client-ip'

function incoming(init: Record<string, string>): Headers {
  return new Headers({ accept: 'application/json', ...init })
}

describe('backendRequestHeaders', () => {
  it('sem fonte confiável: remove x-forwarded-for, x-real-ip e forwarded', () => {
    const headers = backendRequestHeaders(
      incoming({
        'x-forwarded-for': '6.6.6.6',
        'x-real-ip': '6.6.6.6',
        forwarded: 'for=6.6.6.6',
      }),
      {},
    )
    expect(headers.has('x-forwarded-for')).toBe(false)
    expect(headers.has('x-real-ip')).toBe(false)
    expect(headers.has('forwarded')).toBe(false)
    expect(headers.get('accept')).toBe('application/json')
  })

  it('TRUSTED_IP_HEADER: usa só o cabeçalho da plataforma', () => {
    const headers = backendRequestHeaders(
      incoming({ 'x-forwarded-for': '6.6.6.6', 'x-real-ip': '203.0.113.7' }),
      { TRUSTED_IP_HEADER: 'x-real-ip' },
    )
    expect(headers.get('x-forwarded-for')).toBe('203.0.113.7')
    expect(headers.has('x-real-ip')).toBe(false)
  })

  it('TRUSTED_IP_HEADER ausente na requisição: não define', () => {
    const headers = backendRequestHeaders(
      incoming({ 'x-forwarded-for': '6.6.6.6' }),
      { TRUSTED_IP_HEADER: 'x-real-ip' },
    )
    expect(headers.has('x-forwarded-for')).toBe(false)
  })

  it('TRUSTED_PROXY_HOPS: pega a n-ésima entrada da direita', () => {
    const xff = '6.6.6.6, 203.0.113.7, 10.0.0.2'
    expect(
      backendRequestHeaders(incoming({ 'x-forwarded-for': xff }), {
        TRUSTED_PROXY_HOPS: 1,
      }).get('x-forwarded-for'),
    ).toBe('10.0.0.2')
    expect(
      backendRequestHeaders(incoming({ 'x-forwarded-for': xff }), {
        TRUSTED_PROXY_HOPS: 2,
      }).get('x-forwarded-for'),
    ).toBe('203.0.113.7')
  })

  it('TRUSTED_PROXY_HOPS maior que a cadeia: não define', () => {
    const headers = backendRequestHeaders(
      incoming({ 'x-forwarded-for': '6.6.6.6' }),
      { TRUSTED_PROXY_HOPS: 2 },
    )
    expect(headers.has('x-forwarded-for')).toBe(false)
  })

  it('não altera os cabeçalhos recebidos', () => {
    const source = incoming({ 'x-forwarded-for': '6.6.6.6' })
    backendRequestHeaders(source, {})
    expect(source.get('x-forwarded-for')).toBe('6.6.6.6')
  })
})
