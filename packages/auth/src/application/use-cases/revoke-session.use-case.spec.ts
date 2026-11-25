import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import { Login } from './login.use-case.ts'
import { RevokeSession } from './revoke-session.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  for (const email of ['ana@x.com', 'bia@x.com']) {
    await new SignUp(deps).execute({
      name: 'P',
      email,
      password: 'senha-muito-longa',
    })
  }
  const login = new Login(deps)
  const ana = expectTokenPair(
    await login.execute({
      email: 'ana@x.com',
      password: 'senha-muito-longa',
      deviceName: 'Mac',
    }),
  )
  const bia = expectTokenPair(
    await login.execute({
      email: 'bia@x.com',
      password: 'senha-muito-longa',
      deviceName: 'PC',
    }),
  )
  deps.audit.events.length = 0
  return { deps, ana, bia, useCase: new RevokeSession(deps) }
}

describe('RevokeSession', () => {
  it('revoga o aparelho da própria pessoa com device_removed e audita', async () => {
    const { deps, ana, useCase } = await setup()

    await useCase.execute({ userId: 'id-1', sessionId: ana.sessionId })

    expect(await deps.sessions.findById(ana.sessionId)).toMatchObject({
      revokedAt: deps.clock.now(),
      revokedReason: 'device_removed',
    })
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.session_revoked',
        subjectType: 'session',
        subjectId: ana.sessionId,
        outcome: 'success',
        metadata: { reason: 'device_removed' },
      },
    ])
  })

  it('RevokeSession de sessão alheia → not_found e nada muda', async () => {
    const { deps, bia, useCase } = await setup()
    const before = await deps.sessions.findById(bia.sessionId)

    await expect(
      useCase.execute({ userId: 'id-1', sessionId: bia.sessionId }),
    ).rejects.toMatchObject({ code: 'not_found' })

    expect(await deps.sessions.findById(bia.sessionId)).toEqual(before)
    expect(deps.audit.events).toEqual([])
  })

  it('sessão já revogada não muda nem audita de novo', async () => {
    const { deps, ana, useCase } = await setup()
    await deps.sessions.revoke(ana.sessionId, 'logout', deps.clock.now())
    const before = await deps.sessions.findById(ana.sessionId)
    deps.clock.advance(1_000)

    await useCase.execute({ userId: 'id-1', sessionId: ana.sessionId })

    expect(await deps.sessions.findById(ana.sessionId)).toEqual(before)
    expect(deps.audit.events).toEqual([])
  })

  it('sessão inexistente → not_found', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({ userId: 'id-1', sessionId: 'nada' }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })
})
