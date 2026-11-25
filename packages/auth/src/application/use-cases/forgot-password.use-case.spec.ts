import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { ForgotPassword } from './forgot-password.use-case.ts'
import { ResetPassword } from './reset-password.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: 'senha-muito-longa',
  })
  deps.email.sent.length = 0
  return { deps, useCase: new ForgotPassword(deps) }
}

describe('ForgotPassword', () => {
  it('e-mail inexistente resolve sem enviar nada', async () => {
    const { deps, useCase } = await setup()
    const events = deps.audit.events.length

    await expect(
      useCase.execute({ email: 'ninguem@x.com' }),
    ).resolves.toBeUndefined()

    expect(deps.email.sent).toEqual([])
    expect(deps.audit.events).toHaveLength(events)
  })

  it('envia password-reset (e-mail normalizado) e audita o pedido', async () => {
    const { deps, useCase } = await setup()

    await useCase.execute({ email: ' Ana@X.COM ' })

    expect(deps.email.sent).toEqual([
      {
        kind: 'password_reset',
        to: 'ana@x.com',
        data: { name: 'Ana', token: 'token-2' },
      },
    ])
    expect(deps.audit.events.at(-1)).toMatchObject({
      action: 'auth.password_reset_requested',
      actorType: 'person',
      actorId: 'id-1',
      subjectType: 'user',
      subjectId: 'id-1',
      outcome: 'success',
    })
  })

  it('pedido novo invalida o anterior', async () => {
    const { deps, useCase } = await setup()
    await useCase.execute({ email: 'ana@x.com' })
    await useCase.execute({ email: 'ana@x.com' })

    await expect(
      new ResetPassword(deps).execute({
        token: 'token-2',
        newPassword: 'outra-senha-longa',
      }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    await expect(
      new ResetPassword(deps).execute({
        token: 'token-3',
        newPassword: 'outra-senha-longa',
      }),
    ).resolves.toBeUndefined()
  })
})
