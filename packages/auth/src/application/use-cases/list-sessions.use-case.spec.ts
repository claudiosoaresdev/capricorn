import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import { ListSessions } from './list-sessions.use-case.ts'
import { Login } from './login.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

describe('ListSessions', () => {
  it('lista os aparelhos ativos da pessoa, mais recentes primeiro, marcando o atual', async () => {
    const deps = createInMemoryAuthDeps()
    for (const email of ['ana@x.com', 'bia@x.com']) {
      await new SignUp(deps).execute({
        name: 'P',
        email,
        password: 'senha-muito-longa',
      })
    }
    const login = new Login(deps)
    const mac = expectTokenPair(
      await login.execute({
        email: 'ana@x.com',
        password: 'senha-muito-longa',
        deviceName: 'Mac',
      }),
    )
    const macAt = deps.clock.now()
    deps.clock.advance(1_000)
    const pc = expectTokenPair(
      await login.execute({
        email: 'ana@x.com',
        password: 'senha-muito-longa',
        deviceName: 'PC',
      }),
    )
    const pcAt = deps.clock.now()
    const old = expectTokenPair(
      await login.execute({
        email: 'ana@x.com',
        password: 'senha-muito-longa',
        deviceName: 'Velho',
      }),
    )
    await deps.sessions.revoke(old.sessionId, 'logout', deps.clock.now())
    await login.execute({
      email: 'bia@x.com',
      password: 'senha-muito-longa',
      deviceName: 'Da Bia',
    })

    const list = await new ListSessions(deps).execute({
      userId: 'id-1',
      currentSessionId: mac.sessionId,
    })

    expect(list).toEqual([
      {
        id: pc.sessionId,
        deviceName: 'PC',
        deviceKind: 'desktop',
        lastUsedAt: pcAt,
        current: false,
      },
      {
        id: mac.sessionId,
        deviceName: 'Mac',
        deviceKind: 'desktop',
        lastUsedAt: macAt,
        current: true,
      },
    ])
  })
})
