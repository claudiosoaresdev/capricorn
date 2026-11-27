import { describe, expect, it } from 'vitest'

import { claudeEnv, claudeEnvOverrides } from './claude-env.js'

describe('claudeEnv', () => {
  it('keeps only the allowlisted variables', () => {
    const env = claudeEnv({
      PATH: '/usr/bin',
      HOME: '/home/u',
      USER: 'u',
      LOGNAME: 'u',
      SHELL: '/bin/zsh',
      LANG: 'pt_BR.UTF-8',
      LC_ALL: 'pt_BR.UTF-8',
      LC_CTYPE: 'UTF-8',
      TMPDIR: '/tmp',
      TERM: 'xterm',
      XDG_CONFIG_HOME: '/home/u/.config',
      APPDATA: 'C:\\a',
      LOCALAPPDATA: 'C:\\l',
      USERPROFILE: 'C:\\u',
      SystemRoot: 'C:\\Windows',
      DATABASE_URL: 'postgres://x',
      JWT_ACCESS_SECRET: 's',
      CODE_PEPPER: 'p',
      TOTP_ENCRYPTION_KEY: 'k',
      RESEND_API_KEY: 'r',
      ANTHROPIC_API_KEY: 'sk',
      ANTHROPIC_AUTH_TOKEN: 't',
      ANTHROPIC_BASE_URL: 'http://evil',
      ANTHROPIC_CUSTOM_HEADERS: 'x: y',
      CLAUDE_CODE_OAUTH_TOKEN: 'o',
      CLAUDE_CODE_USE_BEDROCK: '1',
      CLAUDE_CODE_USE_VERTEX: '1',
    })

    expect(env).toEqual({
      PATH: '/usr/bin',
      HOME: '/home/u',
      USER: 'u',
      LOGNAME: 'u',
      SHELL: '/bin/zsh',
      LANG: 'pt_BR.UTF-8',
      LC_ALL: 'pt_BR.UTF-8',
      LC_CTYPE: 'UTF-8',
      TMPDIR: '/tmp',
      TERM: 'xterm',
      XDG_CONFIG_HOME: '/home/u/.config',
      APPDATA: 'C:\\a',
      LOCALAPPDATA: 'C:\\l',
      USERPROFILE: 'C:\\u',
      SystemRoot: 'C:\\Windows',
    })
  })

  it('skips allowlisted variables that are unset', () => {
    expect(claudeEnv({ PATH: '/bin', HOME: undefined })).toEqual({
      PATH: '/bin',
    })
  })

  it('reads process.env by default', () => {
    expect(claudeEnv().PATH).toBe(process.env.PATH)
  })
})

describe('claudeEnvOverrides', () => {
  it('keeps the allowlist and removes every other variable, credentials first', () => {
    const overrides = claudeEnvOverrides(
      {
        PATH: '/usr/bin',
        HOME: '/home/u',
        LC_ALL: 'pt_BR.UTF-8',
        TMPDIR: undefined,
        HOMEBREW_PREFIX: undefined,
        ANTHROPIC_MODEL: 'x',
        CLAUDE_CONFIG_DIR: '/outra',
        AWS_PROFILE: 'p',
        GOOGLE_APPLICATION_CREDENTIALS: '/g.json',
        HTTPS_PROXY: 'http://proxy',
        DATABASE_URL: 'postgres://x',
      },
      {},
    )

    expect(overrides).toStrictEqual({
      ANTHROPIC_API_KEY: undefined,
      ANTHROPIC_AUTH_TOKEN: undefined,
      ANTHROPIC_BASE_URL: undefined,
      ANTHROPIC_CUSTOM_HEADERS: undefined,
      CLAUDE_CODE_OAUTH_TOKEN: undefined,
      CLAUDE_CODE_USE_BEDROCK: undefined,
      CLAUDE_CODE_USE_VERTEX: undefined,
      PATH: '/usr/bin',
      HOME: '/home/u',
      LC_ALL: 'pt_BR.UTF-8',
      HOMEBREW_PREFIX: undefined,
      ANTHROPIC_MODEL: undefined,
      CLAUDE_CONFIG_DIR: undefined,
      AWS_PROFILE: undefined,
      GOOGLE_APPLICATION_CREDENTIALS: undefined,
      HTTPS_PROXY: undefined,
      DATABASE_URL: undefined,
    })
  })

  it('applied over any inherited env, leaves exactly what claudeEnv keeps', () => {
    const source = {
      PATH: '/bin',
      TERM: 'xterm',
      ANTHROPIC_API_KEY: 'sk',
      CLAUDE_CODE_OAUTH_TOKEN: 'o',
    }
    // o provider monta o ambiente herdando ANTHROPIC_*/CLAUDE_* e aplica o `env` por cima
    const merged: Record<string, string | undefined> = {
      ...source,
      ANTHROPIC_AUTH_TOKEN: 't',
      ...claudeEnvOverrides(source, source),
    }
    const defined = Object.fromEntries(
      Object.entries(merged).filter(([, value]) => value !== undefined),
    )
    expect(defined).toEqual(claudeEnv(source))
  })

  it('also removes what the provider inherits but the given env does not have', () => {
    const overrides = claudeEnvOverrides(
      { PATH: '/bin' },
      { PATH: '/usr/bin', HOME: '/home/real', CLAUDE_CONFIG_DIR: '/c' },
    )
    expect(overrides).toMatchObject({ PATH: '/bin' })
    expect(overrides).toHaveProperty('HOME', undefined)
    expect(overrides).toHaveProperty('CLAUDE_CONFIG_DIR', undefined)
  })

  it('reads process.env by default', () => {
    expect(claudeEnvOverrides().PATH).toBe(process.env.PATH)
  })
})
