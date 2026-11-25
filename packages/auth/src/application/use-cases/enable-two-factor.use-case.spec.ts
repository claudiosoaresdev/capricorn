import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { EnableTwoFactor } from './enable-two-factor.use-case.ts'
import { ForgotPassword } from './forgot-password.use-case.ts'
import { ResetPassword } from './reset-password.use-case.ts'
import { SetupTwoFactor } from './setup-two-factor.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

const PASSWORD = 'senha-muito-longa'

async function setup({ pending = true } = {}) {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: PASSWORD,
  })
  if (pending) {
    await new SetupTwoFactor(deps).execute({
      userId: 'id-1',
      currentPassword: PASSWORD,
    })
  }
  deps.email.sent.length = 0
  deps.audit.events.length = 0
  return { deps, useCase: new EnableTwoFactor(deps) }
}

describe('EnableTwoFactor', () => {
  it('enable com código errado não liga → invalid_code; enabledAt continua null', async () => {
    const { deps, useCase } = await setup()

    await expect(
      useCase.execute({ userId: 'id-1', code: '000000' }),
    ).rejects.toMatchObject({ code: 'invalid_code' })

    expect((await deps.twoFactors.findByUser('id-1'))?.enabledAt).toBeNull()
    expect(deps.recoveryCodes.items.size).toBe(0)
    expect(deps.email.sent).toEqual([])
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.2fa_failed',
        outcome: 'denied',
        metadata: { step: 'enable', reason: 'invalid_code' },
      },
    ])
  })

  it('enable certo liga, devolve 10 códigos, guarda só hashes e envia two-factor-enabled', async () => {
    const { deps, useCase } = await setup()
    const now = deps.clock.now()

    const { recoveryCodes } = await useCase.execute({
      userId: 'id-1',
      code: ' 123456 ',
    })

    expect(recoveryCodes).toHaveLength(10)
    expect(new Set(recoveryCodes).size).toBe(10)
    expect(await deps.twoFactors.findByUser('id-1')).toMatchObject({
      enabledAt: now,
      lastUsedStep: 1,
    })
    const stored = [...deps.recoveryCodes.items.values()]
    expect(stored.map((c) => c.codeHash).sort()).toEqual(
      recoveryCodes.map((c) => `digest:${c}`).sort(),
    )
    for (const code of recoveryCodes) {
      expect(stored.some((c) => c.codeHash === code)).toBe(false)
    }
    expect(deps.email.sent).toEqual([
      { kind: 'two_factor_enabled', to: 'ana@x.com', data: { name: 'Ana' } },
    ])
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.2fa_enabled',
        subjectType: 'user',
        subjectId: 'id-1',
        outcome: 'success',
      },
    ])
  })

  it('sem setup antes → forbidden', async () => {
    const { useCase } = await setup({ pending: false })

    await expect(
      useCase.execute({ userId: 'id-1', code: '123456' }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('já ligada → forbidden, códigos não mudam', async () => {
    const { deps, useCase } = await setup()
    await useCase.execute({ userId: 'id-1', code: '123456' })
    const before = [...deps.recoveryCodes.items.values()]

    await expect(
      useCase.execute({ userId: 'id-1', code: '654321' }),
    ).rejects.toMatchObject({ code: 'forbidden' })

    expect([...deps.recoveryCodes.items.values()]).toEqual(before)
  })

  it('usuário inexistente → not_found', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({ userId: 'nope', code: '123456' }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('redefinir senha (Task 8) não mexe em TwoFactor', async () => {
    const { deps, useCase } = await setup()
    await useCase.execute({ userId: 'id-1', code: '123456' })
    const before = await deps.twoFactors.findByUser('id-1')
    await new ForgotPassword(deps).execute({ email: 'ana@x.com' })
    const token = deps.email.sent.find((m) => m.kind === 'password_reset')?.data
      .token as string

    await new ResetPassword(deps).execute({
      token,
      newPassword: 'outra-senha-longa',
    })

    const after = await deps.twoFactors.findByUser('id-1')
    expect(after).toEqual(before)
    expect(after?.enabledAt).not.toBeNull()
    expect(await deps.recoveryCodes.countUnused('id-1')).toBe(10)
  })

  it('corrida: dois envios ao mesmo tempo → o segundo perde o enable atômico (forbidden) e não gera códigos', async () => {
    const { deps, useCase } = await setup()

    const results = await Promise.allSettled([
      useCase.execute({ userId: 'id-1', code: '123456' }),
      useCase.execute({ userId: 'id-1', code: '123456' }),
    ])

    expect(results.map((r) => r.status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ])
    const rejected = results.find((r) => r.status === 'rejected')
    expect(rejected?.reason).toMatchObject({ code: 'forbidden' })
    expect(deps.recoveryCodes.items.size).toBe(10)
    expect(deps.email.sent).toHaveLength(1)
  })
})
