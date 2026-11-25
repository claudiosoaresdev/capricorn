import { describe, expect, it } from 'vitest'

import {
  createInMemoryAuthDeps,
  seedCompany,
  seedPerson,
} from '../../testing.ts'
import { ChangeMemberRole } from './change-member-role.use-case.ts'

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
    useCase: new ChangeMemberRole(deps),
  }
}

describe('ChangeMemberRole', () => {
  it('Dono promove Membro a Dono e registra auditoria', async () => {
    const { deps, companyId, owner, member, useCase } = await setup()

    await useCase.execute({
      actor: owner.actor,
      membershipId: member.membership.id,
      role: 'owner',
    })

    expect((await deps.memberships.findById(member.membership.id))?.role).toBe(
      'owner',
    )
    expect(deps.audit.events).toEqual([
      {
        companyId,
        actorType: 'person',
        actorId: owner.user.id,
        action: 'membership.role_changed',
        subjectType: 'membership',
        subjectId: member.membership.id,
        outcome: 'success',
        metadata: { from: 'member', to: 'owner' },
      },
    ])
  })

  it('admin não promove a Dono', async () => {
    const { deps, admin, member, useCase } = await setup()

    await expect(
      useCase.execute({
        actor: admin.actor,
        membershipId: member.membership.id,
        role: 'owner',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' })
    expect((await deps.memberships.findById(member.membership.id))?.role).toBe(
      'member',
    )
  })

  it('admin muda Membro para Admin', async () => {
    const { deps, admin, member, useCase } = await setup()

    await useCase.execute({
      actor: admin.actor,
      membershipId: member.membership.id,
      role: 'admin',
    })

    expect((await deps.memberships.findById(member.membership.id))?.role).toBe(
      'admin',
    )
  })

  it('admin não altera Dono', async () => {
    const { admin, owner, useCase } = await setup()

    await expect(
      useCase.execute({
        actor: admin.actor,
        membershipId: owner.membership.id,
        role: 'member',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('membro não altera ninguém', async () => {
    const { member, admin, useCase } = await setup()

    await expect(
      useCase.execute({
        actor: member.actor,
        membershipId: admin.membership.id,
        role: 'member',
      }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('não rebaixa o último Dono', async () => {
    const { deps, owner, useCase } = await setup()

    await expect(
      useCase.execute({
        actor: owner.actor,
        membershipId: owner.membership.id,
        role: 'admin',
      }),
    ).rejects.toMatchObject({ code: 'last_owner' })
    expect((await deps.memberships.findById(owner.membership.id))?.role).toBe(
      'owner',
    )
  })

  it('rebaixa um Dono quando há outro', async () => {
    const { deps, owner, member, useCase } = await setup()
    await useCase.execute({
      actor: owner.actor,
      membershipId: member.membership.id,
      role: 'owner',
    })

    await useCase.execute({
      actor: owner.actor,
      membershipId: owner.membership.id,
      role: 'admin',
    })

    expect((await deps.memberships.findById(owner.membership.id))?.role).toBe(
      'admin',
    )
  })

  it('vínculo inexistente ou de outra empresa → not_found', async () => {
    const { deps, owner, useCase } = await setup()
    const foreign = await seedPerson(deps, {
      companyId: 'outra',
      name: 'Zed',
      role: 'member',
    })

    await expect(
      useCase.execute({
        actor: owner.actor,
        membershipId: 'nada',
        role: 'admin',
      }),
    ).rejects.toMatchObject({ code: 'not_found' })
    await expect(
      useCase.execute({
        actor: owner.actor,
        membershipId: foreign.membership.id,
        role: 'admin',
      }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('corrida: o repositório recusa atomicamente (o outro Dono saiu ao mesmo tempo) → last_owner, sem auditoria', async () => {
    const { deps, owner, member, useCase } = await setup()
    await useCase.execute({
      actor: owner.actor,
      membershipId: member.membership.id,
      role: 'owner',
    })
    deps.audit.events.length = 0
    deps.memberships.updateRoleUnlessLastOwner = () => Promise.resolve(false)

    await expect(
      useCase.execute({
        actor: owner.actor,
        membershipId: owner.membership.id,
        role: 'admin',
      }),
    ).rejects.toMatchObject({ code: 'last_owner' })
    expect(deps.audit.events).toEqual([])
  })
})
