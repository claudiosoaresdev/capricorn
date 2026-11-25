import { describe, expect, it } from 'vitest'

import { loadConfig } from './env.js'

describe('loadConfig', () => {
  it('aplica os padrões', () => {
    expect(loadConfig({})).toEqual({
      nodeEnv: 'development',
      host: '0.0.0.0',
      port: 3333,
      logLevel: 'info',
      corsOrigins: ['http://localhost:5174'],
      claudeBin: 'claude',
      claudeWorkdir: undefined,
    })
  })

  it('lê valores do ambiente e separa as origens do CORS', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      PORT: '8080',
      CORS_ORIGIN: 'https://a.com, https://b.com',
      CLAUDE_WORKDIR: '/sandbox',
    })

    expect(config.port).toBe(8080)
    expect(config.nodeEnv).toBe('production')
    expect(config.corsOrigins).toEqual(['https://a.com', 'https://b.com'])
    expect(config.claudeWorkdir).toBe('/sandbox')
  })

  it('rejeita valores inválidos', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow()
  })
})
