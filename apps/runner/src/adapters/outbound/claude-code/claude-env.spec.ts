import { describe, expect, it } from 'vitest'

import { claudeEnv } from './claude-env.js'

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
