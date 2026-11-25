import { describe, expect, it } from 'vitest'

import { addDays } from '../../domain/policies.ts'
import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import { Login } from './login.use-case.ts'
import { RefreshSession } from './refresh-session.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

const SECOND = 1_000
const DAY = 86_400 * SECOND

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: 'senha-muito-longa',
  })
  const pair = expectTokenPair(
    await new Login(deps).execute({
      email: 'ana@x.com',
      password: 'senha-muito-longa',
      deviceName: 'Mac',
    }),
  )
  deps.audit.events.length = 0
  return { deps, pair, useCase: new RefreshSession(deps) }
}

describe('RefreshSession', () => {
  it('refresh rotaciona: token antigo marcado usado, novo diferente, sessão tocada', async () => {
    const { deps, pair, useCase } = await setup()
    deps.clock.advance(10 * 60 * SECOND)
    const now = deps.clock.now()

    const next = await useCase.execute({ refreshToken: pair.refreshToken })

    expect(next.refreshToken).not.toBe(pair.refreshToken)
    expect(next.sessionId).toBe(pair.sessionId)
    expect(next.accessToken).toBe(`access:id-1:${pair.sessionId}`)
    const old = await deps.refreshTokens.findByHash(
      `digest:${pair.refreshToken}`,
    )
    const fresh = await deps.refreshTokens.findByHash(
      `digest:${next.refreshToken}`,
    )
    expect(old).toMatchObject({ usedAt: now, replacedById: fresh?.id })
    expect(fresh).toMatchObject({
      sessionId: pair.sessionId,
      usedAt: null,
      expiresAt: addDays(now, 30),
    })
    expect((await deps.sessions.findById(pair.sessionId))?.lastUsedAt).toEqual(
      now,
    )
  })

  it('refresh reusado dentro de 30 s emite outro par sem revogar', async () => {
    const { deps, pair, useCase } = await setup()
    const first = await useCase.execute({ refreshToken: pair.refreshToken })
    const usedAt = deps.clock.now()
    deps.clock.advance(29 * SECOND)

    const second = await useCase.execute({ refreshToken: pair.refreshToken })

    expect(second.refreshToken).not.toBe(first.refreshToken)
    expect(second.sessionId).toBe(pair.sessionId)
    expect(
      await deps.refreshTokens.findByHash(`digest:${second.refreshToken}`),
    ).toMatchObject({
      sessionId: pair.sessionId,
      usedAt: null,
    })
    expect(
      await deps.refreshTokens.findByHash(`digest:${pair.refreshToken}`),
    ).toMatchObject({
      usedAt,
    })
    const session = await deps.sessions.findById(pair.sessionId)
    expect(session?.revokedAt).toBeNull()
    expect(session?.lastUsedAt).toEqual(deps.clock.now())
    await expect(
      useCase.execute({ refreshToken: first.refreshToken }),
    ).resolves.toMatchObject({ sessionId: pair.sessionId })
  })

  it('refresh reusado exatamente aos 30 s ainda está na graça', async () => {
    const { deps, pair, useCase } = await setup()
    await useCase.execute({ refreshToken: pair.refreshToken })
    deps.clock.advance(30 * SECOND)

    await expect(
      useCase.execute({ refreshToken: pair.refreshToken }),
    ).resolves.toMatchObject({ sessionId: pair.sessionId })
  })

  it('refresh reusado após 30 s revoga a sessão (refresh_reuse) e audita', async () => {
    const { deps, pair, useCase } = await setup()
    const first = await useCase.execute({ refreshToken: pair.refreshToken })
    deps.clock.advance(31 * SECOND)
    const now = deps.clock.now()

    await expect(
      useCase.execute({ refreshToken: pair.refreshToken }),
    ).rejects.toMatchObject({ code: 'refresh_reuse' })

    const session = await deps.sessions.findById(pair.sessionId)
    expect(session).toMatchObject({
      revokedAt: now,
      revokedReason: 'refresh_reuse',
    })
    expect(deps.audit.events).toEqual([
      {
        actorType: 'system',
        action: 'auth.refresh_reuse',
        subjectType: 'session',
        subjectId: pair.sessionId,
        outcome: 'denied',
        metadata: { userId: 'id-1' },
      },
    ])
    await expect(
      useCase.execute({ refreshToken: first.refreshToken }),
    ).rejects.toMatchObject({ code: 'session_revoked' })
  })

  it('markUsed false (corrida) cai na janela de graça', async () => {
    const { deps, pair, useCase } = await setup()
    const repo = deps.refreshTokens
    const realMarkUsed = repo.markUsed.bind(repo)
    // Outra requisição vence a corrida entre o findByHash e o markUsed.
    repo.markUsed = async (id, at) => {
      await realMarkUsed(id, at, 'rt-winner')
      return false
    }
    const oldId = [...repo.items.keys()][0]

    const next = await useCase.execute({ refreshToken: pair.refreshToken })

    expect(next.refreshToken).not.toBe(pair.refreshToken)
    expect(next.sessionId).toBe(pair.sessionId)
    expect(
      await deps.refreshTokens.findByHash(`digest:${next.refreshToken}`),
    ).toMatchObject({
      sessionId: pair.sessionId,
      usedAt: null,
    })
    expect((await deps.sessions.findById(pair.sessionId))?.revokedAt).toBeNull()
    expect(deps.audit.events).toEqual([])
    expect(repo.items.size).toBe(2)
    const graceToken = await repo.findByHash(`digest:${next.refreshToken}`)
    expect(graceToken?.id).not.toBe(oldId)
    expect(graceToken?.id).not.toBe('rt-winner')
    expect(await repo.findByHash(`digest:${pair.refreshToken}`)).toMatchObject({
      id: oldId,
      replacedById: 'rt-winner',
    })
  })

  it('refresh inativo 30 d → session_expired', async () => {
    const { deps, pair, useCase } = await setup()
    deps.clock.advance(30 * DAY)

    await expect(
      useCase.execute({ refreshToken: pair.refreshToken }),
    ).rejects.toMatchObject({ code: 'session_expired' })
  })

  it('refresh 1 ms antes dos 30 d ainda vale', async () => {
    const { deps, pair, useCase } = await setup()
    deps.clock.advance(30 * DAY - 1)

    await expect(
      useCase.execute({ refreshToken: pair.refreshToken }),
    ).resolves.toMatchObject({ sessionId: pair.sessionId })
  })

  it('sessão além de 90 d → session_expired mesmo com refresh novo', async () => {
    const { deps, pair, useCase } = await setup()
    let token = pair.refreshToken
    for (let i = 0; i < 3; i += 1) {
      deps.clock.advance(29 * DAY)
      token = (await useCase.execute({ refreshToken: token })).refreshToken
    }
    deps.clock.advance(3 * DAY)

    await expect(
      useCase.execute({ refreshToken: token }),
    ).rejects.toMatchObject({
      code: 'session_expired',
    })
  })

  it('sessão expirada vence antes da graça e do reuso', async () => {
    const { deps, pair, useCase } = await setup()
    await useCase.execute({ refreshToken: pair.refreshToken })
    const session = deps.sessions.items.get(pair.sessionId)
    if (!session) throw new Error('sessão ausente')
    deps.sessions.items.set(pair.sessionId, {
      ...session,
      absoluteExpiresAt: deps.clock.now(),
    })

    await expect(
      useCase.execute({ refreshToken: pair.refreshToken }),
    ).rejects.toMatchObject({ code: 'session_expired' })
    expect((await deps.sessions.findById(pair.sessionId))?.revokedAt).toBeNull()
  })

  it('refresh de sessão revogada → session_revoked', async () => {
    const { deps, pair, useCase } = await setup()
    await deps.sessions.revoke(pair.sessionId, 'logout', deps.clock.now())

    await expect(
      useCase.execute({ refreshToken: pair.refreshToken }),
    ).rejects.toMatchObject({ code: 'session_revoked' })
  })

  it('refresh desconhecido → invalid_token', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({ refreshToken: 'nada' }),
    ).rejects.toMatchObject({
      code: 'invalid_token',
    })
  })

  it('refresh cuja sessão sumiu → invalid_token', async () => {
    const { deps, pair, useCase } = await setup()
    deps.sessions.items.delete(pair.sessionId)

    await expect(
      useCase.execute({ refreshToken: pair.refreshToken }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })
})
