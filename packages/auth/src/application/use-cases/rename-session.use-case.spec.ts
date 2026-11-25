import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps, expectTokenPair } from '../../testing.ts'
import { Login } from './login.use-case.ts'
import { RenameSession } from './rename-session.use-case.ts'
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
  return { deps, ana, bia, useCase: new RenameSession(deps) }
}

describe('RenameSession', () => {
  it('RenameSession troca o nome da própria sessão (com trim) e audita', async () => {
    const { deps, ana, useCase } = await setup()

    await useCase.execute({
      userId: 'id-1',
      sessionId: ana.sessionId,
      deviceName: '  Mac do trabalho  ',
    })

    expect((await deps.sessions.findById(ana.sessionId))?.deviceName).toBe(
      'Mac do trabalho',
    )
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.session_renamed',
        subjectType: 'session',
        subjectId: ana.sessionId,
        outcome: 'success',
      },
    ])
  })

  it('sessão alheia ou inexistente → not_found e nada muda', async () => {
    const { deps, bia, useCase } = await setup()

    await expect(
      useCase.execute({
        userId: 'id-1',
        sessionId: bia.sessionId,
        deviceName: 'Meu',
      }),
    ).rejects.toMatchObject({ code: 'not_found' })
    await expect(
      useCase.execute({ userId: 'id-1', sessionId: 'nada', deviceName: 'Meu' }),
    ).rejects.toMatchObject({ code: 'not_found' })

    expect((await deps.sessions.findById(bia.sessionId))?.deviceName).toBe('PC')
    expect(deps.audit.events).toEqual([])
  })
})
