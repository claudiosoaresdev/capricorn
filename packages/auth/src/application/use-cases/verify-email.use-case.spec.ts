import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { SignUp } from './sign-up.use-case.ts'
import { VerifyEmail } from './verify-email.use-case.ts'

const HOUR = 3_600_000

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: 'senha-muito-longa',
  })
  return { deps, useCase: new VerifyEmail(deps) }
}

describe('VerifyEmail', () => {
  it('marca emailVerifiedAt e consome o token', async () => {
    const { deps, useCase } = await setup()

    await useCase.execute({ token: 'token-1' })

    const user = await deps.users.findByEmail('ana@x.com')
    expect(user?.emailVerifiedAt).toEqual(deps.clock.now())
    await expect(useCase.execute({ token: 'token-1' })).rejects.toMatchObject({
      code: 'invalid_token',
    })
  })

  it('token desconhecido é inválido', async () => {
    const { useCase } = await setup()

    await expect(useCase.execute({ token: 'nada' })).rejects.toMatchObject({
      code: 'invalid_token',
    })
  })

  it('token de outra finalidade é inválido', async () => {
    const { deps, useCase } = await setup()
    await deps.verificationTokens.create({
      id: 'vt-x',
      userId: 'id-1',
      purpose: 'password_reset',
      tokenHash: 'digest:reset',
      expiresAt: new Date('2026-02-01T00:00:00.000Z'),
      usedAt: null,
    })

    await expect(useCase.execute({ token: 'reset' })).rejects.toMatchObject({
      code: 'invalid_token',
    })
  })

  it('expira em 24 h (no instante exato já expirou)', async () => {
    const { deps, useCase } = await setup()
    deps.clock.advance(24 * HOUR - 1)
    await expect(useCase.execute({ token: 'token-1' })).resolves.toBeUndefined()

    const second = await setup()
    second.deps.clock.advance(24 * HOUR)
    await expect(
      second.useCase.execute({ token: 'token-1' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('perde a corrida: markUsed devolve false', async () => {
    const { deps, useCase } = await setup()
    deps.verificationTokens.markUsed = () => Promise.resolve(false)

    await expect(useCase.execute({ token: 'token-1' })).rejects.toMatchObject({
      code: 'invalid_token',
    })
    expect(
      (await deps.users.findByEmail('ana@x.com'))?.emailVerifiedAt,
    ).toBeNull()
  })

  it('audita auth.email_verified', async () => {
    const { deps, useCase } = await setup()

    await useCase.execute({ token: 'token-1' })

    expect(deps.audit.events.at(-1)).toMatchObject({
      action: 'auth.email_verified',
      actorType: 'person',
      actorId: 'id-1',
      subjectType: 'user',
      subjectId: 'id-1',
      outcome: 'success',
    })
  })
})
