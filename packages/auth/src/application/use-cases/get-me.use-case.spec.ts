import { describe, expect, it } from 'vitest'

import { createInMemoryAuthDeps } from '../../testing.ts'
import { CreateCompany } from './create-company.use-case.ts'
import { EnableTwoFactor } from './enable-two-factor.use-case.ts'
import { GetMe } from './get-me.use-case.ts'
import { SetupTwoFactor } from './setup-two-factor.use-case.ts'
import { SignUp } from './sign-up.use-case.ts'
import { VerifyEmail } from './verify-email.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  await new SignUp(deps).execute({
    name: 'Ana',
    email: 'ana@x.com',
    password: 'senha-muito-longa',
  })
  return { deps, useCase: new GetMe(deps) }
}

describe('GetMe', () => {
  it('lista empresas com papel e projectIds', async () => {
    const { deps, useCase } = await setup()
    const { companyId } = await new CreateCompany(deps).execute({
      userId: 'id-1',
      name: 'Acme',
    })

    expect(await useCase.execute({ userId: 'id-1' })).toEqual({
      user: {
        id: 'id-1',
        name: 'Ana',
        email: 'ana@x.com',
        emailVerified: false,
      },
      companies: [{ companyId, name: 'Acme', role: 'owner', projectIds: [] }],
      twoFactor: { enabled: false, recoveryCodesLeft: 0 },
    })
  })

  it('duas etapas ligadas: enabled e quantos códigos de recuperação restam', async () => {
    const { deps, useCase } = await setup()
    await new SetupTwoFactor(deps).execute({
      userId: 'id-1',
      currentPassword: 'senha-muito-longa',
    })
    await new EnableTwoFactor(deps).execute({ userId: 'id-1', code: '123456' })
    const [used] = [...deps.recoveryCodes.items.values()]
    await deps.recoveryCodes.markUsed(used!.id, deps.clock.now())

    expect((await useCase.execute({ userId: 'id-1' })).twoFactor).toEqual({
      enabled: true,
      recoveryCodesLeft: 9,
    })
  })

  it('duas etapas só configuradas (segredo pendente): desligadas, 0 códigos', async () => {
    const { deps, useCase } = await setup()
    await new SetupTwoFactor(deps).execute({
      userId: 'id-1',
      currentPassword: 'senha-muito-longa',
    })

    expect((await useCase.execute({ userId: 'id-1' })).twoFactor).toEqual({
      enabled: false,
      recoveryCodesLeft: 0,
    })
  })

  it('reflete e-mail confirmado', async () => {
    const { deps, useCase } = await setup()
    await new VerifyEmail(deps).execute({ token: 'token-1' })

    const me = await useCase.execute({ userId: 'id-1' })

    expect(me.user.emailVerified).toBe(true)
    expect(me.companies).toEqual([])
  })

  it('ignora vínculo cuja empresa não existe mais', async () => {
    const { deps, useCase } = await setup()
    await deps.memberships.create({
      id: 'm-1',
      userId: 'id-1',
      companyId: 'sumiu',
      role: 'member',
      projectIds: ['p1'],
    })

    expect((await useCase.execute({ userId: 'id-1' })).companies).toEqual([])
  })

  it('usuário inexistente: not_found', async () => {
    const { useCase } = await setup()

    await expect(useCase.execute({ userId: 'nope' })).rejects.toMatchObject({
      code: 'not_found',
    })
  })
})
