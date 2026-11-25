import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import { Login } from './login.use-case.ts'
import { RevokeOtherSessions } from './revoke-other-sessions.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

describe('RevokeOtherSessions', () => {
  it('RevokeOtherSessions revoga todas menos a atual com others_removed e devolve a contagem', async () => {
    const deps = createInMemoryAuthDeps()
    for (const email of ['ana@x.com', 'bia@x.com']) {
      await new SignUp(deps).execute({
        name: 'P',
        email,
        password: 'senha-muito-longa',
      })
    }
    const login = new Login(deps)
    const input = { email: 'ana@x.com', password: 'senha-muito-longa' }
    const current = expectTokenPair(
      await login.execute({ ...input, deviceName: 'Mac' }),
    )
    const pc = expectTokenPair(
      await login.execute({ ...input, deviceName: 'PC' }),
    )
    const tablet = expectTokenPair(
      await login.execute({ ...input, deviceName: 'Tablet' }),
    )
    const old = expectTokenPair(
      await login.execute({ ...input, deviceName: 'Velho' }),
    )
    await deps.sessions.revoke(old.sessionId, 'logout', deps.clock.now())
    const bia = expectTokenPair(
      await login.execute({
        email: 'bia@x.com',
        password: 'senha-muito-longa',
        deviceName: 'Da Bia',
      }),
    )
    deps.clock.advance(1_000)
    deps.audit.events.length = 0

    const result = await new RevokeOtherSessions(deps).execute({
      userId: 'id-1',
      currentSessionId: current.sessionId,
    })

    expect(result).toEqual({ revoked: 2 })
    const now = deps.clock.now()
    for (const id of [pc.sessionId, tablet.sessionId]) {
      expect(await deps.sessions.findById(id)).toMatchObject({
        revokedAt: now,
        revokedReason: 'others_removed',
      })
    }
    expect(
      (await deps.sessions.findById(current.sessionId))?.revokedAt,
    ).toBeNull()
    expect((await deps.sessions.findById(bia.sessionId))?.revokedAt).toBeNull()
    expect((await deps.sessions.findById(old.sessionId))?.revokedReason).toBe(
      'logout',
    )
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.other_sessions_revoked',
        subjectType: 'session',
        subjectId: current.sessionId,
        outcome: 'success',
        metadata: { reason: 'others_removed', revoked: 2 },
      },
    ])
  })
})
