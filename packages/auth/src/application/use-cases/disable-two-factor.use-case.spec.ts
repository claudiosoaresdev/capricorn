import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { DisableTwoFactor } from './disable-two-factor.use-case.ts'
import { EnableTwoFactor } from './enable-two-factor.use-case.ts'
import { Login } from './login.use-case.ts'
import { SetupTwoFactor } from './setup-two-factor.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

const PASSWORD = 'senha-muito-longa'

async function setup({ enable = true } = {}) {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: PASSWORD,
  })
  // sessão aberta antes de ligar as duas etapas
  await new Login(deps).execute({
    email: 'ana@x.com',
    password: PASSWORD,
    deviceName: 'Mac',
  })
  await new SetupTwoFactor(deps).execute({
    userId: 'id-1',
    currentPassword: PASSWORD,
  })
  if (enable) {
    await new EnableTwoFactor(deps).execute({ userId: 'id-1', code: '123456' })
  }
  deps.email.sent.length = 0
  deps.audit.events.length = 0
  return { deps, useCase: new DisableTwoFactor(deps) }
}

describe('DisableTwoFactor', () => {
  it('disable exige senha e código; apaga segredo e códigos; envia two-factor-disabled; sessões continuam', async () => {
    const { deps, useCase } = await setup()
    const activeBefore = await deps.sessions.listActiveForUser(
      'id-1',
      deps.clock.now(),
    )

    await useCase.execute({
      userId: 'id-1',
      currentPassword: PASSWORD,
      code: ' 654321 ',
    })

    expect(await deps.twoFactors.findByUser('id-1')).toBeNull()
    expect(await deps.recoveryCodes.countUnused('id-1')).toBe(0)
    expect(deps.recoveryCodes.items.size).toBe(0)
    expect(
      await deps.sessions.listActiveForUser('id-1', deps.clock.now()),
    ).toEqual(activeBefore)
    expect(activeBefore).toHaveLength(1)
    expect(deps.email.sent).toEqual([
      { kind: 'two_factor_disabled', to: 'ana@x.com', data: { name: 'Ana' } },
    ])
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.2fa_disabled',
        subjectType: 'user',
        subjectId: 'id-1',
        outcome: 'success',
      },
    ])
  })

  it('senha errada → invalid_credentials, audita 2fa_failed, nada muda', async () => {
    const { deps, useCase } = await setup()

    await expect(
      useCase.execute({
        userId: 'id-1',
        currentPassword: 'errada-errada-1',
        code: '654321',
      }),
    ).rejects.toMatchObject({ code: 'invalid_credentials' })

    expect((await deps.twoFactors.findByUser('id-1'))?.enabledAt).not.toBeNull()
    expect((await deps.twoFactors.findByUser('id-1'))?.lastUsedStep).toBe(1)
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.2fa_failed',
        outcome: 'denied',
        metadata: { step: 'disable', reason: 'invalid_credentials' },
      },
    ])
  })

  it('código errado → invalid_code, audita 2fa_failed, nada muda', async () => {
    const { deps, useCase } = await setup()

    await expect(
      useCase.execute({
        userId: 'id-1',
        currentPassword: PASSWORD,
        code: '000000',
      }),
    ).rejects.toMatchObject({ code: 'invalid_code' })

    expect((await deps.twoFactors.findByUser('id-1'))?.enabledAt).not.toBeNull()
    expect(await deps.recoveryCodes.countUnused('id-1')).toBe(10)
    expect(deps.email.sent).toEqual([])
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.2fa_failed',
        outcome: 'denied',
        metadata: { step: 'disable', reason: 'invalid_code' },
      },
    ])
  })

  it('código já usado (mesmo passo) → invalid_code', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({
        userId: 'id-1',
        currentPassword: PASSWORD,
        code: '123456',
      }),
    ).rejects.toMatchObject({ code: 'invalid_code' })
  })

  it('duas etapas só pendentes → forbidden', async () => {
    const { useCase } = await setup({ enable: false })

    await expect(
      useCase.execute({
        userId: 'id-1',
        currentPassword: PASSWORD,
        code: '654321',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('usuário inexistente → not_found', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({
        userId: 'nope',
        currentPassword: PASSWORD,
        code: '654321',
      }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('depois de desligar, o login volta a entregar tokens direto', async () => {
    const { deps, useCase } = await setup()
    await useCase.execute({
      userId: 'id-1',
      currentPassword: PASSWORD,
      code: '654321',
    })

    const result = await new Login(deps).execute({
      email: 'ana@x.com',
      password: PASSWORD,
      deviceName: 'Mac',
    })

    expect('mfaRequired' in result).toBe(false)
  })
})
