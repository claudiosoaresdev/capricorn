import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import { Login } from './login.use-case.ts'
import { Logout } from './logout.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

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
  return { deps, pair, useCase: new Logout(deps) }
}

describe('Logout', () => {
  it('revoga a sessão com logout e audita auth.logout', async () => {
    const { deps, pair, useCase } = await setup()

    await useCase.execute({ sessionId: pair.sessionId })

    expect(await deps.sessions.findById(pair.sessionId)).toMatchObject({
      revokedAt: deps.clock.now(),
      revokedReason: 'logout',
    })
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.logout',
        subjectType: 'session',
        subjectId: pair.sessionId,
        outcome: 'success',
      },
    ])
  })

  it('sessão inexistente ou já revogada não faz nada', async () => {
    const { deps, pair, useCase } = await setup()
    await useCase.execute({ sessionId: pair.sessionId })
    deps.audit.events.length = 0

    await useCase.execute({ sessionId: pair.sessionId })
    await useCase.execute({ sessionId: 'nada' })

    expect(deps.audit.events).toEqual([])
  })
})
