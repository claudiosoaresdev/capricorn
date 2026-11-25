import { describe, expect, it } from 'vitest'

import {
  createInMemoryAuthDeps,
  seedCompany,
  seedPerson,
} from '../../testing.ts'
import { AcceptInvite } from './accept-invite.use-case.ts'
import { CreateInvite } from './create-invite.use-case.ts'
import { PreviewInvite } from './preview-invite.use-case.ts'
import { RevokeInvite } from './revoke-invite.use-case.ts'

const DAY_MS = 24 * 60 * 60 * 1000

async function setup() {
  const deps = createInMemoryAuthDeps()
  const companyId = await seedCompany(deps)
  const owner = await seedPerson(deps, {
    companyId,
    name: 'Dono',
    role: 'owner',
  })
  const { inviteId } = await new CreateInvite(deps).execute({
    actor: owner.actor,
    email: 'bia@x.com',
    role: 'admin',
    projectIds: [],
  })
  const token = deps.email.sent[0]?.data.token as string
  return {
    deps,
    companyId,
    owner,
    inviteId,
    token,
    useCase: new PreviewInvite(deps),
  }
}

describe('PreviewInvite', () => {
  it('convite pendente: empresa, quem convidou, papel e e-mail do convidado', async () => {
    const { token, useCase } = await setup()

    expect(await useCase.execute({ token })).toEqual({
      companyName: 'Acme',
      inviterName: 'Dono',
      role: 'admin',
      email: 'bia@x.com',
    })
  })

  it('não consome o convite nem grava auditoria', async () => {
    const { deps, inviteId, token, useCase } = await setup()
    deps.audit.events.length = 0

    await useCase.execute({ token })
    await useCase.execute({ token })

    expect((await deps.invites.findById(inviteId))?.acceptedAt).toBeNull()
    expect(deps.audit.events).toEqual([])
  })

  it('token desconhecido: invalid_token', async () => {
    const { useCase } = await setup()

    await expect(useCase.execute({ token: 'nada' })).rejects.toMatchObject({
      code: 'invalid_token',
      message: 'Convite inválido ou expirado.',
    })
  })

  it('convite expirado (no instante expiresAt já expirou): invalid_token', async () => {
    const { deps, token, useCase } = await setup()

    deps.clock.advance(7 * DAY_MS - 1)
    await expect(useCase.execute({ token })).resolves.toBeDefined()
    deps.clock.advance(1)
    await expect(useCase.execute({ token })).rejects.toMatchObject({
      code: 'invalid_token',
    })
  })

  it('convite revogado: invalid_token', async () => {
    const { deps, owner, inviteId, token, useCase } = await setup()
    await new RevokeInvite(deps).execute({ actor: owner.actor, inviteId })

    await expect(useCase.execute({ token })).rejects.toMatchObject({
      code: 'invalid_token',
    })
  })

  it('convite já aceito: invalid_token', async () => {
    const { deps, token, useCase } = await setup()
    await new AcceptInvite(deps).execute({
      token,
      newUser: { name: 'Bia', password: 'senha-muito-longa' },
      deviceName: 'Mac',
    })

    await expect(useCase.execute({ token })).rejects.toMatchObject({
      code: 'invalid_token',
    })
  })

  it('empresa ou quem convidou não existe mais: invalid_token (mesma resposta)', async () => {
    const noCompany = await setup()
    noCompany.deps.companies.items.delete(noCompany.companyId)
    const noInviter = await setup()
    noInviter.deps.users.items.delete(noInviter.owner.user.id)

    await expect(
      noCompany.useCase.execute({ token: noCompany.token }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
    await expect(
      noInviter.useCase.execute({ token: noInviter.token }),
    ).rejects.toMatchObject({ code: 'invalid_token' })
  })

  it('a resposta nunca inclui o hash do token', async () => {
    const { token, useCase } = await setup()

    const preview = await useCase.execute({ token })

    expect(JSON.stringify(preview)).not.toContain('digest:')
    expect(Object.keys(preview).sort()).toEqual([
      'companyName',
      'email',
      'inviterName',
      'role',
    ])
  })
})
