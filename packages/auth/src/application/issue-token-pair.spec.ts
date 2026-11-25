import { describe, expect, it } from 'vitest'

import type { Session } from '../domain/entities.ts'
import { addDays } from '../domain/policies.ts'
import { createInMemoryAuthDeps } from '../testing.ts'
import { issueTokenPair } from './issue-token-pair.ts'

function session(now: Date, absoluteExpiresAt: Date): Session {
  return {
    id: 'sess-1',
    userId: 'user-1',
    deviceName: 'Mac',
    deviceKind: 'desktop',
    createdAt: now,
    lastUsedAt: now,
    absoluteExpiresAt,
    revokedAt: null,
    revokedReason: null,
  }
}

describe('issueTokenPair', () => {
  it('grava o hash do refresh com validade de 30 d e assina o access', async () => {
    const deps = createInMemoryAuthDeps()
    const now = deps.clock.now()

    const pair = await issueTokenPair(deps, session(now, addDays(now, 90)), now)

    expect(pair).toEqual({
      accessToken: 'access:user-1:sess-1',
      refreshToken: 'token-1',
      sessionId: 'sess-1',
      expiresIn: 900,
    })
    expect([...deps.refreshTokens.items.values()]).toEqual([
      {
        id: 'id-1',
        sessionId: 'sess-1',
        tokenHash: 'digest:token-1',
        createdAt: now,
        expiresAt: addDays(now, 30),
        usedAt: null,
        replacedById: null,
      },
    ])
  })

  it('o refresh nunca passa do teto absoluto da sessão', async () => {
    const deps = createInMemoryAuthDeps()
    const now = deps.clock.now()

    await issueTokenPair(deps, session(now, addDays(now, 10)), now)

    expect([...deps.refreshTokens.items.values()][0]?.expiresAt).toEqual(
      addDays(now, 10),
    )
  })

  it('usa o id de refresh recebido', async () => {
    const deps = createInMemoryAuthDeps()
    const now = deps.clock.now()

    await issueTokenPair(deps, session(now, addDays(now, 90)), now, 'rt-x')

    expect(deps.refreshTokens.items.has('rt-x')).toBe(true)
  })
})
