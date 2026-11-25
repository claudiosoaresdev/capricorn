import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { EnableTwoFactor } from './enable-two-factor.use-case.ts'
import { RegenerateRecoveryCodes } from './regenerate-recovery-codes.use-case.ts'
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
  await new SetupTwoFactor(deps).execute({
    userId: 'id-1',
    currentPassword: PASSWORD,
  })
  const oldCodes = enable
    ? (
        await new EnableTwoFactor(deps).execute({
          userId: 'id-1',
          code: '123456',
        })
      ).recoveryCodes
    : []
  deps.email.sent.length = 0
  deps.audit.events.length = 0
  return { deps, oldCodes, useCase: new RegenerateRecoveryCodes(deps) }
}

describe('RegenerateRecoveryCodes', () => {
  it('regenerar exige código e invalida os antigos', async () => {
    const { deps, oldCodes, useCase } = await setup()

    const { recoveryCodes } = await useCase.execute({
      userId: 'id-1',
      code: ' 654321 ',
    })

    expect(recoveryCodes).toHaveLength(10)
    expect(recoveryCodes.some((c) => oldCodes.includes(c))).toBe(false)
    const stored = [...deps.recoveryCodes.items.values()]
    expect(stored).toHaveLength(10)
    expect(stored.map((c) => c.codeHash).sort()).toEqual(
      recoveryCodes.map((c) => `digest:${c}`).sort(),
    )
    for (const old of oldCodes) {
      expect(
        await deps.recoveryCodes.findUnused('id-1', `digest:${old}`),
      ).toBeNull()
    }
    expect((await deps.twoFactors.findByUser('id-1'))?.lastUsedStep).toBe(2)
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.recovery_codes_regenerated',
        subjectType: 'user',
        subjectId: 'id-1',
        outcome: 'success',
      },
    ])
  })

  it('código errado → invalid_code; códigos antigos continuam', async () => {
    const { deps, oldCodes, useCase } = await setup()

    await expect(
      useCase.execute({ userId: 'id-1', code: '000000' }),
    ).rejects.toMatchObject({ code: 'invalid_code' })

    expect(
      await deps.recoveryCodes.findUnused(
        'id-1',
        `digest:${oldCodes[0] as string}`,
      ),
    ).not.toBeNull()
    expect(deps.audit.events).toEqual([
      {
        actorType: 'person',
        actorId: 'id-1',
        action: 'auth.2fa_failed',
        outcome: 'denied',
        metadata: { step: 'regenerate_recovery_codes', reason: 'invalid_code' },
      },
    ])
  })

  it('código já usado (mesmo passo) → invalid_code', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({ userId: 'id-1', code: '123456' }),
    ).rejects.toMatchObject({ code: 'invalid_code' })
  })

  it('duas etapas só pendentes → forbidden', async () => {
    const { useCase } = await setup({ enable: false })

    await expect(
      useCase.execute({ userId: 'id-1', code: '654321' }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('usuário inexistente → not_found', async () => {
    const { useCase } = await setup()

    await expect(
      useCase.execute({ userId: 'nope', code: '654321' }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })
})
