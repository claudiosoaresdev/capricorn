import { describe, expect, it } from 'vitest'

import {
  createInMemoryAuthDeps,
  seedCompany,
  seedPerson,
} from '../../testing.ts'
import { ChangeMemberRole } from './change-member-role.use-case.ts'
import { RemoveMember } from './remove-member.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  const companyId = await seedCompany(deps)
  const owner = await seedPerson(deps, {
    companyId,
    name: 'Dono',
    role: 'owner',
  })
  const admin = await seedPerson(deps, {
    companyId,
    name: 'Ada',
    role: 'admin',
  })
  const member = await seedPerson(deps, {
    companyId,
    name: 'Mia',
    role: 'member',
  })
  deps.audit.events.length = 0
  return {
    deps,
    companyId,
    owner,
    admin,
    member,
    useCase: new RemoveMember(deps),
  }
}

describe('RemoveMember', () => {
  it('admin remove Membro e registra auditoria', async () => {
    const { deps, companyId, admin, member, useCase } = await setup()

    await useCase.execute({
      actor: admin.actor,
      membershipId: member.membership.id,
    })

    expect(await deps.memberships.findById(member.membership.id)).toBeNull()
    expect(deps.audit.events).toEqual([
      {
        companyId,
        actorType: 'person',
        actorId: admin.user.id,
        action: 'membership.removed',
        subjectType: 'membership',
        subjectId: member.membership.id,
        outcome: 'success',
        metadata: { role: 'member' },
      },
    ])
  })

  it('admin não remove Dono', async () => {
    const { deps, admin, owner, useCase } = await setup()

    await expect(
      useCase.execute({
        actor: admin.actor,
        membershipId: owner.membership.id,
      }),
    ).rejects.toMatchObject({ code: 'forbidden' })
    expect(await deps.memberships.findById(owner.membership.id)).not.toBeNull()
  })

  it('membro não remove ninguém', async () => {
    const { member, admin, useCase } = await setup()

    await expect(
      useCase.execute({
        actor: member.actor,
        membershipId: admin.membership.id,
      }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('não remove o último Dono', async () => {
    const { deps, owner, useCase } = await setup()

    await expect(
      useCase.execute({
        actor: owner.actor,
        membershipId: owner.membership.id,
      }),
    ).rejects.toMatchObject({ code: 'last_owner' })
    expect(await deps.memberships.findById(owner.membership.id)).not.toBeNull()
  })

  it('Dono sai quando há outro Dono', async () => {
    const { deps, owner, member, useCase } = await setup()
    await new ChangeMemberRole(deps).execute({
      actor: owner.actor,
      membershipId: member.membership.id,
      role: 'owner',
    })

    await useCase.execute({
      actor: owner.actor,
      membershipId: owner.membership.id,
    })

    expect(await deps.memberships.findById(owner.membership.id)).toBeNull()
  })

  it('vínculo inexistente ou de outra empresa → not_found', async () => {
    const { deps, owner, useCase } = await setup()
    const foreign = await seedPerson(deps, {
      companyId: 'outra',
      name: 'Zed',
      role: 'member',
    })

    await expect(
      useCase.execute({ actor: owner.actor, membershipId: 'nada' }),
    ).rejects.toMatchObject({ code: 'not_found' })
    await expect(
      useCase.execute({
        actor: owner.actor,
        membershipId: foreign.membership.id,
      }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('corrida: o repositório recusa atomicamente (o outro Dono saiu ao mesmo tempo) → last_owner, sem auditoria', async () => {
    const { deps, owner, member, useCase } = await setup()
    await new ChangeMemberRole(deps).execute({
      actor: owner.actor,
      membershipId: member.membership.id,
      role: 'owner',
    })
    deps.audit.events.length = 0
    deps.memberships.removeUnlessLastOwner = () => Promise.resolve(false)

    await expect(
      useCase.execute({
        actor: owner.actor,
        membershipId: owner.membership.id,
      }),
    ).rejects.toMatchObject({ code: 'last_owner' })
    expect(deps.audit.events).toEqual([])
  })
})
