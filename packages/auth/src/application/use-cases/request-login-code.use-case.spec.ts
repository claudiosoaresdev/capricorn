import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { RequestLoginCode } from './request-login-code.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: 'senha-muito-longa',
  })
  deps.audit.events.length = 0
  deps.email.sent.length = 0
  return { deps, useCase: new RequestLoginCode(deps) }
}

describe('RequestLoginCode', () => {
  it('e-mail inexistente resolve sem enviar nada e sem gravar código', async () => {
    const { deps, useCase } = await setup()

    await expect(
      useCase.execute({ email: 'ninguem@x.com', deviceName: 'Mac' }),
    ).resolves.toBeUndefined()

    expect(deps.email.sent).toEqual([])
    expect(deps.loginCodes.items.size).toBe(0)
    expect(deps.audit.events).toEqual([])
  })

  it('envia login-code com 6 dígitos e grava só o HMAC', async () => {
    const { deps, useCase } = await setup()
    const now = deps.clock.now()

    await useCase.execute({ email: ' Ana@X.com ', deviceName: '  Mac da Ana ' })

    expect(deps.email.sent).toEqual([
      {
        kind: 'login_code',
        to: 'ana@x.com',
        data: { name: 'Ana', code: '000001', deviceName: 'Mac da Ana' },
      },
    ])
    const [stored] = [...deps.loginCodes.items.values()]
    expect(stored).toEqual({
      id: expect.any(String),
      userId: 'id-1',
      codeHash: 'hmac:000001',
      expiresAt: new Date(now.getTime() + 10 * 60_000),
      attempts: 0,
      usedAt: null,
    })
    expect(JSON.stringify(stored)).not.toContain('"000001"')
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.login_code_requested',
        subjectType: 'user',
        subjectId: 'id-1',
        outcome: 'success',
        ip: undefined,
      },
    ])
  })

  it('pedido novo invalida o código anterior', async () => {
    const { deps, useCase } = await setup()

    await useCase.execute({ email: 'ana@x.com', deviceName: 'Mac' })
    await useCase.execute({ email: 'ana@x.com', deviceName: 'Mac' })

    const active = await deps.loginCodes.findActiveForUser(
      'id-1',
      deps.clock.now(),
    )
    expect(active?.codeHash).toBe('hmac:000002')
    expect(deps.loginCodes.items.size).toBe(2)
  })
})
