import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { ChangePassword } from './change-password.use-case.ts'
import { Login } from './login.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: 'senha-muito-longa',
  })
  const login = new Login(deps)
  for (const deviceName of ['Notebook', 'Escritório']) {
    await login.execute({
      email: 'ana@x.com',
      password: 'senha-muito-longa',
      deviceName,
    })
  }
  const [current, other] = await deps.sessions.listActiveForUser(
    'id-1',
    deps.clock.now(),
  )
  return {
    deps,
    currentId: current?.id as string,
    otherId: other?.id as string,
    useCase: new ChangePassword(deps),
  }
}

describe('ChangePassword', () => {
  it('exige a senha atual', async () => {
    const { deps, currentId, useCase } = await setup()

    await expect(
      useCase.execute({
        userId: 'id-1',
        sessionId: currentId,
        currentPassword: 'errada-errada-1',
        newPassword: 'outra-senha-longa',
      }),
    ).rejects.toMatchObject({ code: 'invalid_credentials' })
    expect((await deps.users.findById('id-1'))?.passwordHash).toBe(
      'hashed:senha-muito-longa',
    )
  })

  it('usuário inexistente é not_found', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({
        userId: 'fantasma',
        sessionId: 's',
        currentPassword: 'senha-muito-longa',
        newPassword: 'outra-senha-longa',
      }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('valida a senha nova', async () => {
    const { currentId, useCase } = await setup()

    await expect(
      useCase.execute({
        userId: 'id-1',
        sessionId: currentId,
        currentPassword: 'senha-muito-longa',
        newPassword: 'curta',
      }),
    ).rejects.toMatchObject({ code: 'weak_password' })
  })

  it('troca o hash, revoga as outras sessões (password_change) e mantém a atual', async () => {
    const { deps, currentId, otherId, useCase } = await setup()
    deps.clock.advance(1000)

    const result = await useCase.execute({
      userId: 'id-1',
      sessionId: currentId,
      currentPassword: 'senha-muito-longa',
      newPassword: 'outra-senha-longa',
    })

    expect(result).toEqual({ revoked: 1 })
    const user = await deps.users.findById('id-1')
    expect(user?.passwordHash).toBe('hashed:outra-senha-longa')
    expect(user?.passwordChangedAt).toEqual(deps.clock.now())
    const active = await deps.sessions.listActiveForUser(
      'id-1',
      deps.clock.now(),
    )
    expect(active.map((s) => s.id)).toEqual([currentId])
    const revoked = (await deps.sessions.findById(otherId))?.revokedReason
    expect(revoked).toBe('password_change')
    expect(deps.audit.events.at(-1)).toMatchObject({
      action: 'auth.password_changed',
      actorType: 'person',
      actorId: 'id-1',
      subjectType: 'user',
      subjectId: 'id-1',
      outcome: 'success',
    })
  })

  it('avisa por e-mail e conta só as outras sessões ativas (sem a atual, revogadas ou vencidas)', async () => {
    const { deps, currentId, otherId, useCase } = await setup()
    const login = new Login(deps)
    await login.execute({
      email: 'ana@x.com',
      password: 'senha-muito-longa',
      deviceName: 'Velho',
    })
    await deps.sessions.revoke(otherId, 'logout', deps.clock.now())
    const [, , expired] = [...deps.sessions.items.values()]
    if (!expired) throw new Error('sessão ausente')
    deps.sessions.items.set(expired.id, {
      ...expired,
      absoluteExpiresAt: deps.clock.now(),
    })
    deps.email.sent.length = 0

    const result = await useCase.execute({
      userId: 'id-1',
      sessionId: currentId,
      currentPassword: 'senha-muito-longa',
      newPassword: 'outra-senha-longa',
    })

    expect(result).toEqual({ revoked: 0 })
    expect(deps.email.sent).toEqual([
      { kind: 'password_changed', to: 'ana@x.com', data: { name: 'Ana' } },
    ])
  })
})
