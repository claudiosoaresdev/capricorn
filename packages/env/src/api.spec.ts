import { describe, expect, it } from 'vitest'

import { loadApiConfig as loadConfig } from './api.ts'

/** Variáveis obrigatórias com valores válidos. */
const REQUIRED_TEST_ENV = {
  DATABASE_URL: 'postgresql://capricorn:capricorn@localhost:5433/capricorn',
  JWT_ACCESS_SECRET: 'j'.repeat(32),
  CODE_PEPPER: 'p'.repeat(32),
  TOTP_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
} as const

const testEnv = (
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> => ({
  ...REQUIRED_TEST_ENV,
  ...overrides,
})

describe('loadApiConfig', () => {
  it('aplica os padrões', () => {
    expect(loadConfig(testEnv())).toEqual({
      nodeEnv: 'development',
      host: '0.0.0.0',
      port: 3333,
      logLevel: 'info',
      corsOrigins: ['http://localhost:3000'],
      claudeBin: 'claude',
      claudeWorkdir: undefined,
      databaseUrl: REQUIRED_TEST_ENV.DATABASE_URL,
      jwtAccessSecret: REQUIRED_TEST_ENV.JWT_ACCESS_SECRET,
      appUrl: 'http://localhost:3000',
      emailFrom: 'Capricorn <no-reply@capricorn.local>',
      mail: { kind: 'ethereal', user: undefined, pass: undefined },
      trustProxy: false,
      codePepper: REQUIRED_TEST_ENV.CODE_PEPPER,
      totpEncryptionKey: REQUIRED_TEST_ENV.TOTP_ENCRYPTION_KEY,
      agentAllowedEmails: [],
      apiDocs: true,
    })
  })

  it.each([
    ['development', undefined, true],
    ['test', undefined, true],
    ['production', undefined, false],
    ['production', 'true', true],
    ['development', 'false', false],
  ] as const)(
    'NODE_ENV=%s API_DOCS=%s → apiDocs %s',
    (nodeEnv, raw, expected) => {
      const config = loadConfig(
        testEnv({
          NODE_ENV: nodeEnv,
          API_DOCS: raw,
          APP_URL: 'https://capricorn.app',
          MAIL_TRANSPORT: 'memory',
        }),
      )
      expect(config.apiDocs).toBe(expected)
    },
  )

  it('API_DOCS só aceita true ou false', () => {
    expect(() => loadConfig(testEnv({ API_DOCS: 'sim' }))).toThrow('API_DOCS')
  })

  it('lê valores do ambiente e separa as origens do CORS', () => {
    const config = loadConfig(
      testEnv({
        NODE_ENV: 'production',
        PORT: '8080',
        CORS_ORIGIN: 'https://a.com, https://b.com',
        CLAUDE_WORKDIR: '/sandbox',
        APP_URL: 'https://capricorn.app',
        EMAIL_FROM: 'Capricorn <oi@capricorn.app>',
        RESEND_API_KEY: 're_123',
        ETHEREAL_USER: 'u',
        ETHEREAL_PASS: 'p',
        TRUST_PROXY: 'true',
      }),
    )

    expect(config.port).toBe(8080)
    expect(config.nodeEnv).toBe('production')
    expect(config.corsOrigins).toEqual(['https://a.com', 'https://b.com'])
    expect(config.claudeWorkdir).toBe('/sandbox')
    expect(config.appUrl).toBe('https://capricorn.app')
    expect(config.emailFrom).toBe('Capricorn <oi@capricorn.app>')
    expect(config.mail).toEqual({ kind: 'resend', apiKey: 're_123' })
    expect(config.trustProxy).toBe(true)
  })

  it('rejeita valores inválidos', () => {
    expect(() => loadConfig(testEnv({ PORT: 'abc' }))).toThrow()
    expect(() => loadConfig(testEnv({ TRUST_PROXY: 'talvez' }))).toThrow(
      'TRUST_PROXY',
    )
  })

  it.each([
    ['false', false],
    ['true', true],
    [' TRUE ', true],
    ['10.0.0.5', ['10.0.0.5']],
    ['10.0.0.5, 10.0.0.0/8', ['10.0.0.5', '10.0.0.0/8']],
    ['::1,fd00::/8', ['::1', 'fd00::/8']],
  ] as const)('TRUST_PROXY=%j → %j', (raw, expected) => {
    expect(loadConfig(testEnv({ TRUST_PROXY: raw })).trustProxy).toEqual(
      expected,
    )
  })

  // Número de saltos não: o Fastify instalado o trata como "não confia em ninguém" (um cliente
  // direto falsificaria os saltos), então aceitar só daria uma falsa sensação de configurado.
  it.each([
    '',
    'talvez',
    '1',
    '2',
    '-1',
    '1.5',
    '10.0.0.5,',
    '10.0.0.5,proxy',
    '300.0.0.1',
  ])('TRUST_PROXY=%j é recusado', (raw) => {
    expect(() => loadConfig(testEnv({ TRUST_PROXY: raw }))).toThrow(
      'TRUST_PROXY',
    )
  })

  it.each([
    ['', []],
    ['  ', []],
    ['ana@exemplo.com', ['ana@exemplo.com']],
    [
      ' Ana@Exemplo.COM , bia@exemplo.com,',
      ['ana@exemplo.com', 'bia@exemplo.com'],
    ],
    ['ana@exemplo.com,ANA@exemplo.com', ['ana@exemplo.com']],
  ] as const)('AGENT_ALLOWED_EMAILS=%j → %j', (raw, expected) => {
    expect(
      loadConfig(testEnv({ AGENT_ALLOWED_EMAILS: raw })).agentAllowedEmails,
    ).toEqual(expected)
  })

  it.each(['ana', 'ana@exemplo.com, bia', 'ana@@exemplo.com'])(
    'AGENT_ALLOWED_EMAILS=%j é recusado',
    (raw) => {
      expect(() => loadConfig(testEnv({ AGENT_ALLOWED_EMAILS: raw }))).toThrow(
        'AGENT_ALLOWED_EMAILS',
      )
    },
  )

  it.each(['development', 'test', 'production'])(
    'sem AGENT_ALLOWED_EMAILS ninguém usa os agentes (NODE_ENV=%s)',
    (nodeEnv) => {
      const config = loadConfig(
        testEnv({
          NODE_ENV: nodeEnv,
          APP_URL: 'https://capricorn.app',
          MAIL_TRANSPORT: 'memory',
        }),
      )
      expect(config.agentAllowedEmails).toEqual([])
    },
  )

  it.each(Object.keys(REQUIRED_TEST_ENV))('exige %s', (name) => {
    expect(() => loadConfig(testEnv({ [name]: undefined }))).toThrow(name)
  })

  it('JWT_ACCESS_SECRET curto falha', () => {
    expect(() =>
      loadConfig(testEnv({ JWT_ACCESS_SECRET: 'j'.repeat(31) })),
    ).toThrow('JWT_ACCESS_SECRET')
  })

  it('JWT_ACCESS_SECRET conta bytes, não caracteres', () => {
    // 16 × "ç" = 32 bytes em UTF-8
    expect(
      loadConfig(testEnv({ JWT_ACCESS_SECRET: 'ç'.repeat(16) }))
        .jwtAccessSecret,
    ).toBe('ç'.repeat(16))
  })

  it('CODE_PEPPER curto falha', () => {
    expect(() => loadConfig(testEnv({ CODE_PEPPER: 'p'.repeat(31) }))).toThrow(
      'CODE_PEPPER',
    )
  })

  it.each([
    ['16 bytes', Buffer.alloc(16, 1).toString('base64')],
    ['33 bytes', Buffer.alloc(33, 1).toString('base64')],
    ['fora de base64', '!'.repeat(44)],
  ])('TOTP_ENCRYPTION_KEY com %s falha', (_label, key) => {
    expect(() => loadConfig(testEnv({ TOTP_ENCRYPTION_KEY: key }))).toThrow(
      'TOTP_ENCRYPTION_KEY',
    )
  })

  it('padrão do transporte de e-mail por NODE_ENV', () => {
    expect(loadConfig(testEnv({ NODE_ENV: 'development' })).mail.kind).toBe(
      'ethereal',
    )
    expect(loadConfig(testEnv({ NODE_ENV: 'test' })).mail).toEqual({
      kind: 'memory',
    })
    expect(
      loadConfig(
        testEnv({
          NODE_ENV: 'production',
          RESEND_API_KEY: 're_123',
          EMAIL_FROM: 'Capricorn <oi@capricorn.app>',
          APP_URL: 'https://capricorn.app',
        }),
      ).mail.kind,
    ).toBe('resend')
  })

  it('MAIL_TRANSPORT explícito vence o padrão', () => {
    expect(
      loadConfig(
        testEnv({
          NODE_ENV: 'production',
          MAIL_TRANSPORT: 'memory',
          APP_URL: 'https://capricorn.app',
        }),
      ).mail.kind,
    ).toBe('memory')
  })

  it('ethereal leva as credenciais opcionais', () => {
    expect(
      loadConfig(
        testEnv({
          MAIL_TRANSPORT: 'ethereal',
          ETHEREAL_USER: 'u',
          ETHEREAL_PASS: 'p',
        }),
      ).mail,
    ).toEqual({ kind: 'ethereal', user: 'u', pass: 'p' })
  })

  it('resend sem RESEND_API_KEY falha', () => {
    expect(() =>
      loadConfig(
        testEnv({
          MAIL_TRANSPORT: 'resend',
          EMAIL_FROM: 'Capricorn <oi@capricorn.app>',
        }),
      ),
    ).toThrow('RESEND_API_KEY')
  })

  it('resend sem EMAIL_FROM falha', () => {
    expect(() =>
      loadConfig(testEnv({ MAIL_TRANSPORT: 'resend', RESEND_API_KEY: 're_1' })),
    ).toThrow('EMAIL_FROM')
  })

  it.each(['ftp://capricorn.app', 'javascript:alert(1)'])(
    'APP_URL fora de http/https falha (%s)',
    (url) => {
      expect(() => loadConfig(testEnv({ APP_URL: url }))).toThrow('APP_URL')
    },
  )

  it('produção sem APP_URL falha', () => {
    expect(() =>
      loadConfig(
        testEnv({
          NODE_ENV: 'production',
          MAIL_TRANSPORT: 'memory',
        }),
      ),
    ).toThrow('APP_URL')
  })
})
