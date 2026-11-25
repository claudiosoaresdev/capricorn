import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { EnableTwoFactor } from './enable-two-factor.use-case.ts'
import { SetupTwoFactor } from './setup-two-factor.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'

const PASSWORD = 'senha-muito-longa'

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: PASSWORD,
  })
  deps.email.sent.length = 0
  return { deps, useCase: new SetupTwoFactor(deps) }
}

describe('SetupTwoFactor', () => {
  it('setup exige senha atual → invalid_credentials, audita 2fa_failed, nada gravado', async () => {
    const { deps, useCase } = await setup()
    deps.audit.events.length = 0

    await expect(
      useCase.execute({ userId: 'id-1', currentPassword: 'errada-errada-1' }),
    ).rejects.toMatchObject({ code: 'invalid_credentials' })

    expect(await deps.twoFactors.findByUser('id-1')).toBeNull()
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.2fa_failed',
        outcome: 'denied',
        metadata: { step: 'setup', reason: 'invalid_credentials' },
      },
    ])
  })

  it('usuário inexistente → not_found', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({ userId: 'nope', currentPassword: PASSWORD }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('setup grava segredo cifrado e pendente; devolve uri otpauth://totp/Capricorn:{email}?…', async () => {
    const { deps, useCase } = await setup()

    const result = await useCase.execute({
      userId: 'id-1',
      currentPassword: PASSWORD,
    })

    expect(result).toEqual({
      secret: 'JBSWY3DPEHPK3PXP',
      otpauthUri:
        'otpauth://totp/Capricorn:ana%40x.com?secret=JBSWY3DPEHPK3PXP&issuer=Capricorn',
    })
    expect(result.otpauthUri.startsWith('otpauth://totp/Capricorn:')).toBe(true)
    expect(await deps.twoFactors.findByUser('id-1')).toEqual({
      userId: 'id-1',
      secretEncrypted: 'plain:JBSWY3DPEHPK3PXP',
      enabledAt: null,
      lastUsedStep: null,
      createdAt: deps.clock.now(),
    })
    expect(deps.email.sent).toEqual([])
  })

  it('setup de novo enquanto pendente troca o segredo', async () => {
    const { deps, useCase } = await setup()
    await useCase.execute({ userId: 'id-1', currentPassword: PASSWORD })
    deps.secretCipher.encrypt = (plain) => `plain2:${plain}`

    await useCase.execute({ userId: 'id-1', currentPassword: PASSWORD })

    expect((await deps.twoFactors.findByUser('id-1'))?.secretEncrypted).toBe(
      'plain2:JBSWY3DPEHPK3PXP',
    )
  })

  it('com duas etapas já ligadas → forbidden e não volta a pendente', async () => {
    const { deps, useCase } = await setup()
    await useCase.execute({ userId: 'id-1', currentPassword: PASSWORD })
    await new EnableTwoFactor(deps).execute({ userId: 'id-1', code: '123456' })
    const before = await deps.twoFactors.findByUser('id-1')

    await expect(
      useCase.execute({ userId: 'id-1', currentPassword: PASSWORD }),
    ).rejects.toMatchObject({ code: 'forbidden' })

    expect(await deps.twoFactors.findByUser('id-1')).toEqual(before)
    expect(before?.enabledAt).not.toBeNull()
  })
})
