import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { ClaudeAuth } from './claude-auth.adapter.js'

const fake = fileURLToPath(
  new URL('../../../testing/fake-claude.mjs', import.meta.url),
)
const auth = (mode: string) =>
  new ClaudeAuth({
    binary: process.execPath,
    prefixArgs: [fake, `--auth=${mode}`],
  })

describe('ClaudeAuth', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('isLoggedIn true when loggedIn is true', async () => {
    await expect(auth('in').isLoggedIn()).resolves.toBe(true)
  })

  it('isLoggedIn false when loggedIn is false', async () => {
    await expect(auth('out').isLoggedIn()).resolves.toBe(false)
  })

  it('isLoggedIn false when the command exits non-zero', async () => {
    await expect(auth('out-exit1').isLoggedIn()).resolves.toBe(false)
  })

  it('isLoggedIn false when the field is missing', async () => {
    await expect(auth('missing-field').isLoggedIn()).resolves.toBe(false)
  })

  it('isLoggedIn false on invalid JSON', async () => {
    await expect(auth('garbage').isLoggedIn()).resolves.toBe(false)
  })

  it('does not pass credentials or secrets to the claude process', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://segredo')
    vi.stubEnv('ANTHROPIC_API_KEY', 'sk-teste')
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'tok-teste')
    vi.stubEnv('CLAUDE_CODE_OAUTH_TOKEN', 'oauth-teste')

    await expect(auth('env-clean').isLoggedIn()).resolves.toBe(true)
  })

  it('isLoggedIn false when binary missing', async () => {
    await expect(
      new ClaudeAuth({ binary: '/nao/existe/claude' }).isLoggedIn(),
    ).resolves.toBe(false)
  })

  it('uses the claude binary from PATH by default', async () => {
    vi.stubEnv('PATH', '')

    await expect(new ClaudeAuth().isLoggedIn()).resolves.toBe(false)
  })
})
