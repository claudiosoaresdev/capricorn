import { afterEach, describe, expect, it, vi } from 'vitest'

import { createWebEnv, serverEnv } from './web.ts'

describe('createWebEnv', () => {
  it('usa a API local por padrão (vazio = ausente)', () => {
    expect(createWebEnv({}).PUBLIC_API_URL).toBe('http://localhost:3333')
    expect(createWebEnv({ PUBLIC_API_URL: '' }).PUBLIC_API_URL).toBe(
      'http://localhost:3333',
    )
  })

  it('guarda a URL pública da API sem barra final', () => {
    expect(
      createWebEnv({ PUBLIC_API_URL: 'https://api.capricorn.app/' })
        .PUBLIC_API_URL,
    ).toBe('https://api.capricorn.app')
  })

  it('lista as variáveis inválidas', () => {
    expect(() => createWebEnv({ PUBLIC_API_URL: 'não é url' })).toThrow(
      'Variáveis de ambiente inválidas: PUBLIC_API_URL',
    )
  })

  it('com `window` (jsdom nos testes do web) ainda valida como servidor', () => {
    vi.stubGlobal('window', {})
    try {
      expect(
        createWebEnv({ NODE_ENV: 'test', PUBLIC_API_URL: 'http://api.test' })
          .PUBLIC_API_URL,
      ).toBe('http://api.test')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('serverEnv', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('valida uma vez e reaproveita enquanto o ambiente não muda', () => {
    vi.stubEnv('PUBLIC_API_URL', 'http://api.test:1')
    const first = serverEnv()
    expect(first.PUBLIC_API_URL).toBe('http://api.test:1')
    expect(serverEnv()).toBe(first)

    vi.stubEnv('PUBLIC_API_URL', 'http://api.test:2')
    expect(serverEnv().PUBLIC_API_URL).toBe('http://api.test:2')
  })
})
