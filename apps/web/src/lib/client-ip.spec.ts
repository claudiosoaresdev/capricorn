import { describe, expect, it } from 'vitest'

import { trustedClientIp } from './client-ip'

function incoming(init: Record<string, string>): Headers {
  return new Headers({ accept: 'application/json', ...init })
}

describe('trustedClientIp', () => {
  it('sem fonte confiável: ignora x-forwarded-for, x-real-ip e forwarded', () => {
    expect(
      trustedClientIp(
        incoming({
          'x-forwarded-for': '6.6.6.6',
          'x-real-ip': '6.6.6.6',
          forwarded: 'for=6.6.6.6',
        }),
        {},
      ),
    ).toBeUndefined()
  })

  it('TRUSTED_IP_HEADER: usa só o cabeçalho da plataforma', () => {
    expect(
      trustedClientIp(
        incoming({ 'x-forwarded-for': '6.6.6.6', 'x-real-ip': '203.0.113.7' }),
        { TRUSTED_IP_HEADER: 'x-real-ip' },
      ),
    ).toBe('203.0.113.7')
  })

  it('TRUSTED_IP_HEADER ausente na requisição: nenhum IP', () => {
    expect(
      trustedClientIp(incoming({ 'x-forwarded-for': '6.6.6.6' }), {
        TRUSTED_IP_HEADER: 'x-real-ip',
      }),
    ).toBeUndefined()
  })

  it('TRUSTED_PROXY_HOPS: n-ésima entrada da direita', () => {
    const headers = incoming({
      'x-forwarded-for': '6.6.6.6, 198.51.100.4, 203.0.113.7',
    })
    expect(trustedClientIp(headers, { TRUSTED_PROXY_HOPS: 1 })).toBe(
      '203.0.113.7',
    )
    expect(trustedClientIp(headers, { TRUSTED_PROXY_HOPS: 2 })).toBe(
      '198.51.100.4',
    )
  })

  it('TRUSTED_PROXY_HOPS com cadeia curta: nenhum IP', () => {
    expect(
      trustedClientIp(incoming({ 'x-forwarded-for': '203.0.113.7' }), {
        TRUSTED_PROXY_HOPS: 2,
      }),
    ).toBeUndefined()
  })
})
