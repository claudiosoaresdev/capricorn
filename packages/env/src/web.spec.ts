import { afterEach, describe, expect, it, vi } from 'vitest'

import { createWebEnv, serverEnv, warnIfNoClientIpSource } from './web.ts'

describe('createWebEnv', () => {
  it('usa a API local por padrão', () => {
    expect(createWebEnv({}).API_URL).toBe('http://localhost:3333')
  })

  it('aceita valores válidos', () => {
    const env = createWebEnv({
      API_URL: 'https://api.capricorn.app',
      APP_URL: 'https://capricorn.app',
    })
    expect(env.API_URL).toBe('https://api.capricorn.app')
    expect(env.APP_URL).toBe('https://capricorn.app')
  })

  it('lista as variáveis inválidas', () => {
    expect(() =>
      createWebEnv({ API_URL: 'não é url', APP_URL: 'nem esta' }),
    ).toThrow('Variáveis de ambiente inválidas: API_URL, APP_URL')
  })
})

describe('createWebEnv · APP_URL', () => {
  it('guarda só a origem (sem caminho nem barra final)', () => {
    expect(
      createWebEnv({ APP_URL: 'https://capricorn.app/qualquer/' }).APP_URL,
    ).toBe('https://capricorn.app')
  })

  it('é opcional (vazio = ausente)', () => {
    expect(createWebEnv({ APP_URL: '' }).APP_URL).toBeUndefined()
  })
})

describe('createWebEnv · IP do cliente', () => {
  it('aceita TRUSTED_IP_HEADER (normalizado) ou TRUSTED_PROXY_HOPS', () => {
    expect(createWebEnv({ TRUSTED_IP_HEADER: 'X-Real-IP' })).toMatchObject({
      TRUSTED_IP_HEADER: 'x-real-ip',
    })
    expect(createWebEnv({ TRUSTED_PROXY_HOPS: '2' })).toMatchObject({
      TRUSTED_PROXY_HOPS: 2,
    })
  })

  it('vazio é o mesmo que ausente', () => {
    const env = createWebEnv({
      TRUSTED_IP_HEADER: '',
      TRUSTED_PROXY_HOPS: '',
    })
    expect(env.TRUSTED_IP_HEADER).toBeUndefined()
    expect(env.TRUSTED_PROXY_HOPS).toBeUndefined()
  })

  it('rejeita valores inválidos e os dois juntos', () => {
    expect(() => createWebEnv({ TRUSTED_PROXY_HOPS: '0' })).toThrow(
      'TRUSTED_PROXY_HOPS',
    )
    expect(() => createWebEnv({ TRUSTED_IP_HEADER: 'x real ip' })).toThrow(
      'TRUSTED_IP_HEADER',
    )
    expect(() =>
      createWebEnv({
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

describe('createWebEnv · PUBLIC_API_URL', () => {
  it('sem ela, o QR do pareamento usa a API_URL', () => {
    expect(
      createWebEnv({ API_URL: 'http://api.interna:3333' }).PUBLIC_API_URL,
    ).toBe('http://api.interna:3333')
  })

  it('com ela, a URL pública da API (sem barra final)', () => {
    expect(
      createWebEnv({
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

describe('createWebEnv · só no servidor', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('no navegador as variáveis do servidor ficam inacessíveis', () => {
    vi.stubGlobal('window', {})
    const env = createWebEnv({ NODE_ENV: 'production' })
    expect(() => env.API_URL).toThrow()
  })

  it('nos testes (jsdom, NODE_ENV=test) o código de servidor ainda lê', () => {
    vi.stubGlobal('window', {})
    expect(createWebEnv({ NODE_ENV: 'test' }).API_URL).toBe(
      'http://localhost:3333',
    )
  })
})
