import { afterEach, describe, expect, it, vi } from 'vitest'

import { parseServerEnv, serverEnv, warnIfNoClientIpSource } from './web.ts'

describe('parseServerEnv', () => {
  it('usa a API local por padrão', () => {
    expect(parseServerEnv({}).API_URL).toBe('http://localhost:3333')
  })

  it('aceita valores válidos', () => {
    const env = parseServerEnv({
      API_URL: 'https://api.capricorn.app',
      APP_URL: 'https://capricorn.app',
    })
    expect(env.API_URL).toBe('https://api.capricorn.app')
    expect(env.APP_URL).toBe('https://capricorn.app')
  })

  it('lista as variáveis inválidas', () => {
    expect(() =>
      parseServerEnv({ API_URL: 'não é url', APP_URL: 'nem esta' }),
    ).toThrow('Variáveis de ambiente inválidas: API_URL, APP_URL')
  })
})

describe('parseServerEnv · APP_URL', () => {
  it('guarda só a origem (sem caminho nem barra final)', () => {
    expect(
      parseServerEnv({ APP_URL: 'https://capricorn.app/qualquer/' }).APP_URL,
    ).toBe('https://capricorn.app')
  })

  it('é opcional (vazio = ausente)', () => {
    expect(parseServerEnv({ APP_URL: '' }).APP_URL).toBeUndefined()
  })
})

describe('parseServerEnv · IP do cliente', () => {
  it('aceita TRUSTED_IP_HEADER (normalizado) ou TRUSTED_PROXY_HOPS', () => {
    expect(parseServerEnv({ TRUSTED_IP_HEADER: 'X-Real-IP' })).toMatchObject({
      TRUSTED_IP_HEADER: 'x-real-ip',
    })
    expect(parseServerEnv({ TRUSTED_PROXY_HOPS: '2' })).toMatchObject({
      TRUSTED_PROXY_HOPS: 2,
    })
  })

  it('vazio é o mesmo que ausente', () => {
    const env = parseServerEnv({
      TRUSTED_IP_HEADER: '',
      TRUSTED_PROXY_HOPS: '',
    })
    expect(env.TRUSTED_IP_HEADER).toBeUndefined()
    expect(env.TRUSTED_PROXY_HOPS).toBeUndefined()
  })

  it('rejeita valores inválidos e os dois juntos', () => {
    expect(() => parseServerEnv({ TRUSTED_PROXY_HOPS: '0' })).toThrow(
      'TRUSTED_PROXY_HOPS',
    )
    expect(() => parseServerEnv({ TRUSTED_IP_HEADER: 'x real ip' })).toThrow(
      'TRUSTED_IP_HEADER',
    )
    expect(() =>
      parseServerEnv({
        TRUSTED_IP_HEADER: 'x-real-ip',
        TRUSTED_PROXY_HOPS: '1',
      }),
    ).toThrow('TRUSTED_IP_HEADER')
  })
})

describe('serverEnv', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('valida uma vez e reaproveita enquanto o ambiente não muda', () => {
    vi.stubEnv('API_URL', 'http://api.test:1')
    const first = serverEnv()
    expect(first.API_URL).toBe('http://api.test:1')
    expect(serverEnv()).toBe(first)

    vi.stubEnv('API_URL', 'http://api.test:2')
    expect(serverEnv().API_URL).toBe('http://api.test:2')
  })
})

describe('parseServerEnv · PUBLIC_API_URL', () => {
  it('sem ela, o QR do pareamento usa a API_URL', () => {
    expect(
      parseServerEnv({ API_URL: 'http://api.interna:3333' }).PUBLIC_API_URL,
    ).toBe('http://api.interna:3333')
  })

  it('com ela, a URL pública da API (sem barra final)', () => {
    expect(
      parseServerEnv({
        API_URL: 'http://api.interna:3333',
        PUBLIC_API_URL: 'https://api.capricorn.app/',
      }).PUBLIC_API_URL,
    ).toBe('https://api.capricorn.app')
  })
})

describe('warnIfNoClientIpSource', () => {
  const base = { API_URL: 'http://localhost:3333' }

  it('produção sem TRUSTED_IP_HEADER nem TRUSTED_PROXY_HOPS → avisa', () => {
    const warn = vi.fn()
    warnIfNoClientIpSource({ ...base, NODE_ENV: 'production' }, warn)
    expect(warn).toHaveBeenCalledOnce()
    expect(warn.mock.calls[0]?.[0]).toMatch(
      /TRUSTED_IP_HEADER.*TRUSTED_PROXY_HOPS/,
    )
  })

  it('produção com uma das duas → quieto', () => {
    const warn = vi.fn()
    warnIfNoClientIpSource(
      { ...base, NODE_ENV: 'production', TRUSTED_IP_HEADER: 'x-real-ip' },
      warn,
    )
    warnIfNoClientIpSource(
      { ...base, NODE_ENV: 'production', TRUSTED_PROXY_HOPS: '1' },
      warn,
    )
    expect(warn).not.toHaveBeenCalled()
  })

  it('fora de produção → quieto', () => {
    const warn = vi.fn()
    warnIfNoClientIpSource({ ...base, NODE_ENV: 'development' }, warn)
    expect(warn).not.toHaveBeenCalled()
  })
})
