import { describe, expect, it } from 'vitest'

import {
  createInMemoryAuthDeps,
  seedCompany,
  seedPerson,
} from '../../testing.ts'
import { CreateInvite } from './create-invite.use-case.ts'
import { RevokeInvite } from './revoke-invite.use-case.ts'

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
    role: 'member',
    projectIds: [],
  })
  deps.audit.events.length = 0
  return { deps, companyId, owner, inviteId, useCase: new RevokeInvite(deps) }
}

describe('RevokeInvite', () => {
  it('revoga e registra auditoria', async () => {
    const { deps, companyId, owner, inviteId, useCase } = await setup()

    await useCase.execute({ actor: owner.actor, inviteId })

    expect((await deps.invites.findById(inviteId))?.revokedAt).toEqual(
      deps.clock.now(),
    )
    expect(deps.audit.events).toEqual([
      {
        companyId,
        actorType: 'person',
        actorId: owner.user.id,
        action: 'invite.revoked',
        subjectType: 'invite',
        subjectId: inviteId,
        outcome: 'success',
      },
    ])
  })

  it('membro não revoga', async () => {
    const { deps, companyId, inviteId, useCase } = await setup()
    const member = await seedPerson(deps, {
      companyId,
      name: 'Mia',
      role: 'member',
    })

    await expect(
      useCase.execute({ actor: member.actor, inviteId }),
    ).rejects.toMatchObject({ code: 'forbidden' })
    expect((await deps.invites.findById(inviteId))?.revokedAt).toBeNull()
  })

  it('convite inexistente → not_found', async () => {
    const { owner, useCase } = await setup()

    await expect(
      useCase.execute({ actor: owner.actor, inviteId: 'nada' }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('convite de outra empresa → not_found, nada muda', async () => {
    const { deps, owner, inviteId, useCase } = await setup()

    await expect(
      useCase.execute({
        actor: { ...owner.actor, companyId: 'outra' },
        inviteId,
      }),
    ).rejects.toMatchObject({ code: 'not_found' })
    expect((await deps.invites.findById(inviteId))?.revokedAt).toBeNull()
  })

  it('convite já revogado → not_found', async () => {
    const { owner, inviteId, useCase } = await setup()
    await useCase.execute({ actor: owner.actor, inviteId })

    await expect(
      useCase.execute({ actor: owner.actor, inviteId }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('convite já aceito → not_found', async () => {
    const { deps, owner, inviteId, useCase } = await setup()
    await deps.invites.markAccepted(inviteId, deps.clock.now())

    await expect(
      useCase.execute({ actor: owner.actor, inviteId }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })
})
