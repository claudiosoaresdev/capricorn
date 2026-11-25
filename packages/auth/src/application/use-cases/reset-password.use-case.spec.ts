import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { ForgotPassword } from './forgot-password.use-case.ts'
import { Login } from './login.use-case.ts'
import { ResetPassword } from './reset-password.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

const HOUR = 3_600_000
const NEW_PASSWORD = 'outra-senha-longa'

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: 'senha-muito-longa',
  })
  const login = new Login(deps)
  await login.execute({
    email: 'ana@x.com',
    password: 'senha-muito-longa',
    deviceName: 'Notebook',
  })
  await login.execute({
    email: 'ana@x.com',
    password: 'senha-muito-longa',
    deviceName: 'Escritório',
  })
  await new ForgotPassword(deps).execute({ email: 'ana@x.com' })
  const resetToken = deps.email.sent.find((m) => m.kind === 'password_reset')
    ?.data.token as string
  deps.email.sent.length = 0
  return { deps, resetToken, useCase: new ResetPassword(deps) }
}

describe('ResetPassword', () => {
  it('troca o hash, revoga todas as sessões e envia password-changed', async () => {
    const { deps, resetToken, useCase } = await setup()
    deps.clock.advance(1000)
    const sessionIds = (
      await deps.sessions.listActiveForUser('id-1', deps.clock.now())
    ).map((s) => s.id)

    await useCase.execute({ token: resetToken, newPassword: NEW_PASSWORD })

    const user = await deps.users.findByEmail('ana@x.com')
    expect(user?.passwordHash).toBe(await deps.passwords.hash(NEW_PASSWORD))
    expect(user?.passwordChangedAt).toEqual(deps.clock.now())
    expect(
      await deps.sessions.listActiveForUser('id-1', deps.clock.now()),
    ).toEqual([])
    expect(sessionIds).toHaveLength(2)
    for (const id of sessionIds) {
      expect((await deps.sessions.findById(id))?.revokedReason).toBe(
        'password_reset',
      )
    }
    expect(deps.email.sent).toEqual([
      { kind: 'password_changed', to: 'ana@x.com', data: { name: 'Ana' } },
    ])
    expect(deps.audit.events.at(-1)).toMatchObject({
      action: 'auth.password_reset',
      actorType: 'person',
      actorId: 'id-1',
      subjectType: 'user',
      subjectId: 'id-1',
      outcome: 'success',
    })
  })

  it('é de uso único', async () => {
    const { resetToken, useCase } = await setup()
    await useCase.execute({ token: resetToken, newPassword: NEW_PASSWORD })

    await expect(
      useCase.execute({ token: resetToken, newPassword: NEW_PASSWORD }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('expira em 1 h (no instante exato já expirou)', async () => {
    const { deps, resetToken, useCase } = await setup()
    deps.clock.advance(HOUR - 1)
    await expect(
      useCase.execute({ token: resetToken, newPassword: NEW_PASSWORD }),
    ).resolves.toBeUndefined()

    const second = await setup()
    second.deps.clock.advance(HOUR)
    await expect(
      second.useCase.execute({
        token: second.resetToken,
        newPassword: NEW_PASSWORD,
      }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('token desconhecido ou de outra finalidade é inválido', async () => {
    const { deps, useCase } = await setup()
    await deps.verificationTokens.create({
      id: 'vt-x',
      userId: 'id-1',
      purpose: 'email_verification',
      tokenHash: 'digest:verif',
      expiresAt: new Date('2027-01-01T00:00:00.000Z'),
      usedAt: null,
    })

    await expect(
      useCase.execute({ token: 'nada', newPassword: NEW_PASSWORD }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    await expect(
      useCase.execute({ token: 'verif', newPassword: NEW_PASSWORD }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('perde a corrida: markUsed devolve false', async () => {
    const { deps, resetToken, useCase } = await setup()
    deps.verificationTokens.markUsed = () => Promise.resolve(false)

    await expect(
      useCase.execute({ token: resetToken, newPassword: NEW_PASSWORD }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    expect((await deps.users.findByEmail('ana@x.com'))?.passwordHash).toBe(
      'hashed:senha-muito-longa',
    )
  })

  it('confirma o e-mail se não estava confirmado', async () => {
    const { deps, resetToken, useCase } = await setup()

    await useCase.execute({ token: resetToken, newPassword: NEW_PASSWORD })

    expect(
      (await deps.users.findByEmail('ana@x.com'))?.emailVerifiedAt,
    ).toEqual(deps.clock.now())
  })

  it('não muda a data de confirmação se o e-mail já estava confirmado', async () => {
    const { deps, resetToken, useCase } = await setup()
    const confirmedAt = new Date('2026-01-01T00:00:00.000Z')
    await deps.users.update('id-1', { emailVerifiedAt: confirmedAt })
    deps.clock.advance(1000)

    await useCase.execute({ token: resetToken, newPassword: NEW_PASSWORD })

    expect(
      (await deps.users.findByEmail('ana@x.com'))?.emailVerifiedAt,
    ).toEqual(confirmedAt)
  })

  it('valida a senha nova', async () => {
    const { deps, resetToken, useCase } = await setup()

    await expect(
      useCase.execute({ token: resetToken, newPassword: 'curta' }),
    ).rejects.toMatchObject({ code: 'weak_password' })
    await expect(
      useCase.execute({ token: resetToken, newPassword: NEW_PASSWORD }),
    ).resolves.toBeUndefined()
    expect(deps.email.sent).toHaveLength(1)
  })
})
