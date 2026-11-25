import { describe, expect, it } from 'vitest'

import type { User } from '../domain/entities.ts'
import { addDays } from '../domain/policies.ts'
import { createInMemoryAuthDeps } from '../testing.ts'
import { completeFirstFactor } from './complete-first-factor.ts'

const ana: User = {
  id: 'u1',
  email: 'ana@x.com',
  name: 'Ana',
  passwordHash: 'hashed:senha-muito-longa',
  emailVerifiedAt: null,
  passwordChangedAt: null,
  createdAt: new Date('2025-12-01T00:00:00.000Z'),
}

async function setup() {
  const deps = createInMemoryAuthDeps()
  await deps.users.create(ana)
  return { deps, now: deps.clock.now() }
}

describe('completeFirstFactor', () => {
  it('sem duas etapas → TokenPair e sessão desktop', async () => {
    const { deps, now } = await setup()

    const result = await completeFirstFactor(
      deps,
      ana,
      'password',
      'Mac da Ana',
      now,
    )

    expect(result).toEqual({
      accessToken: 'access:u1:id-1',
      refreshToken: 'token-1',
      sessionId: 'id-1',
      expiresIn: 900,
    })
    expect(await deps.sessions.findById('id-1')).toEqual({
      id: 'id-1',
      userId: 'u1',
      deviceName: 'Mac da Ana',
      deviceKind: 'desktop',
      createdAt: now,
      lastUsedAt: now,
      absoluteExpiresAt: addDays(now, 90),
      revokedAt: null,
      revokedReason: null,
    })
    expect(deps.mfaChallenges.items.size).toBe(0)
  })

  it('com duas etapas ligadas → MfaChallengeResult, nenhuma sessão criada, desafio de 5 min gravado como hash', async () => {
    const { deps, now } = await setup()
    await deps.twoFactors.upsertPending('u1', 'plain:SECRET')
    await deps.twoFactors.enable('u1', now, 1)

    const result = await completeFirstFactor(
      deps,
      ana,
      'email_code',
      'Mac da Ana',
      now,
    )

    expect(result).toEqual({
      mfaRequired: true,
      challengeToken: 'token-1',
      expiresIn: 300,
    })
    expect(deps.sessions.items.size).toBe(0)
    expect(deps.refreshTokens.items.size).toBe(0)
    expect(await deps.mfaChallenges.findByHash('digest:token-1')).toEqual({
      id: 'id-1',
      userId: 'u1',
      tokenHash: 'digest:token-1',
      method: 'email_code',
      expiresAt: new Date(now.getTime() + 300_000),
      attempts: 0,
      usedAt: null,
    })
    expect(await deps.mfaChallenges.findByHash('token-1')).toBeNull()
  })

  it('duas etapas pendentes (setup sem enable) contam como desligadas', async () => {
    const { deps, now } = await setup()
    await deps.twoFactors.upsertPending('u1', 'plain:SECRET')

    const result = await completeFirstFactor(deps, ana, 'password', 'Mac', now)

    expect(result).toMatchObject({ sessionId: 'id-1', expiresIn: 900 })
    expect(deps.sessions.items.size).toBe(1)
    expect(deps.mfaChallenges.items.size).toBe(0)
  })
})
