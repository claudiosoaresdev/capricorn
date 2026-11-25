import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { ResendEmailVerification } from './resend-email-verification.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'
import { VerifyEmail } from './verify-email.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: 'senha-muito-longa',
  })
  return { deps, useCase: new ResendEmailVerification(deps) }
}

describe('ResendEmailVerification', () => {
  it('invalida o token anterior e envia um novo', async () => {
    const { deps, useCase } = await setup()

    await useCase.execute({ userId: 'id-1' })

    expect(deps.email.sent).toHaveLength(2)
    expect(deps.email.sent[1]).toMatchObject({
      kind: 'email_verification',
      to: 'ana@x.com',
      data: { name: 'Ana', token: 'token-2' },
    })
    await expect(
      new VerifyEmail(deps).execute({ token: 'token-1' }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    await expect(
      new VerifyEmail(deps).execute({ token: 'token-2' }),
    ).resolves.toBeUndefined()
  })

  it('não reenvia a quem já confirmou', async () => {
    const { deps, useCase } = await setup()
    await new VerifyEmail(deps).execute({ token: 'token-1' })

    await useCase.execute({ userId: 'id-1' })

    expect(deps.email.sent).toHaveLength(1)
  })

  it('usuário inexistente: not_found', async () => {
    const { useCase } = await setup()

    await expect(useCase.execute({ userId: 'nope' })).rejects.toMatchObject({
      code: 'not_found',
    })
  })
})
