import { describe, expect, it } from 'vitest'

import { addDays } from '../../domain/policies.ts'
import {
  createInMemoryAuthDeps,
  seedCompany,
  seedPerson,
} from '../../testing.ts'
import { CreateInvite } from './create-invite.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  const companyId = await seedCompany(deps)
  const owner = await seedPerson(deps, {
    companyId,
    name: 'Dono',
    role: 'owner',
  })
  deps.companies.projects.set('p1', companyId)
  deps.companies.projects.set('p-outra', 'company-outra')
  deps.audit.events.length = 0
  return { deps, companyId, owner, useCase: new CreateInvite(deps) }
}

describe('CreateInvite', () => {
  it('grava convite com hash do token, validade de 7 d e envia e-mail', async () => {
    const { deps, companyId, owner, useCase } = await setup()
    const now = deps.clock.now()

    const { inviteId } = await useCase.execute({
      actor: owner.actor,
      email: ' Bia@Exemplo.COM ',
      role: 'admin',
      projectIds: ['p1'],
    })

    expect(await deps.invites.findById(inviteId)).toEqual({
      id: inviteId,
      companyId,
      email: 'bia@exemplo.com',
      role: 'admin',
      projectIds: ['p1'],
      tokenHash: expect.stringMatching(/^digest:/) as string,
      invitedById: owner.user.id,
      expiresAt: addDays(now, 7),
      acceptedAt: null,
      revokedAt: null,
    })
    expect(deps.email.sent).toEqual([
      {
        kind: 'invite',
        to: 'bia@exemplo.com',
        data: {
          inviterName: 'Dono',
          companyName: 'Acme',
          role: 'admin',
          token: expect.any(String) as string,
        },
      },
    ])
    const token = deps.email.sent[0]?.data.token as string
    expect((await deps.invites.findById(inviteId))?.tokenHash).toBe(
      deps.digest.digest(token),
    )
    expect(deps.audit.events).toEqual([
      {
        companyId,
        actorType: 'person',
        actorId: owner.user.id,
        action: 'invite.created',
        subjectType: 'invite',
        subjectId: inviteId,
        outcome: 'success',
        metadata: { email: 'bia@exemplo.com', role: 'admin' },
      },
    ])
  })

  it.each([
    ['de outra empresa', ['p1', 'p-outra']],
    ['inexistente', ['p-nenhum']],
  ])(
    'projeto %s → not_found, nada gravado nem enviado',
    async (_label, projectIds) => {
      const { deps, owner, useCase } = await setup()

      await expect(
        useCase.execute({
          actor: owner.actor,
          email: 'bia@exemplo.com',
          role: 'member',
          projectIds,
        }),
      ).rejects.toMatchObject({ code: 'not_found' })

      expect(deps.invites.items.size).toBe(0)
      expect(deps.email.sent).toHaveLength(0)
    },
  )

  it('projectIds repetidos são gravados uma vez', async () => {
    const { deps, owner, useCase } = await setup()

    const { inviteId } = await useCase.execute({
      actor: owner.actor,
      email: 'bia@exemplo.com',
      role: 'member',
      projectIds: ['p1', 'p1'],
    })

    expect((await deps.invites.findById(inviteId))?.projectIds).toEqual(['p1'])
  })

  it('membro não convida', async () => {
    const { deps, companyId, useCase } = await setup()
    const member = await seedPerson(deps, {
      companyId,
      name: 'Mia',
      role: 'member',
    })

    await expect(
      useCase.execute({
        actor: member.actor,
        email: 'a@x.com',
        role: 'member',
        projectIds: [],
      }),
    ).rejects.toMatchObject({ code: 'forbidden' })
    expect(deps.email.sent).toHaveLength(0)
  })

  it('admin convida admin e membro', async () => {
    const { deps, companyId, useCase } = await setup()
    const admin = await seedPerson(deps, {
      companyId,
      name: 'Ada',
      role: 'admin',
    })

    await expect(
      useCase.execute({
        actor: admin.actor,
        email: 'a@x.com',
        role: 'admin',
        projectIds: [],
      }),
    ).resolves.toHaveProperty('inviteId')
  })

  it('convidar exige e-mail confirmado do ator', async () => {
    const { deps, companyId, useCase } = await setup()
    const unverified = await seedPerson(deps, {
      companyId,
      name: 'Ula',
      role: 'admin',
      verified: false,
    })

    await expect(
      useCase.execute({
        actor: unverified.actor,
        email: 'a@x.com',
        role: 'member',
        projectIds: [],
      }),
    ).rejects.toMatchObject({ code: 'email_not_verified' })
    expect(deps.email.sent).toHaveLength(0)
  })

  it('ator inexistente → not_found', async () => {
    const { owner, useCase } = await setup()

    await expect(
      useCase.execute({
        actor: { ...owner.actor, userId: 'fantasma' },
        email: 'a@x.com',
        role: 'member',
        projectIds: [],
      }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('empresa inexistente → not_found', async () => {
    const { owner, useCase } = await setup()

    await expect(
      useCase.execute({
        actor: { ...owner.actor, companyId: 'fantasma' },
        email: 'a@x.com',
        role: 'member',
        projectIds: [],
      }),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('reenviar invalida o convite anterior', async () => {
    const { deps, owner, useCase } = await setup()
    const first = await useCase.execute({
      actor: owner.actor,
      email: 'bia@x.com',
      role: 'member',
      projectIds: [],
    })

    const second = await useCase.execute({
      actor: owner.actor,
      email: 'BIA@x.com',
      role: 'member',
      projectIds: [],
    })

    expect((await deps.invites.findById(first.inviteId))?.revokedAt).toEqual(
      deps.clock.now(),
    )
    expect((await deps.invites.findById(second.inviteId))?.revokedAt).toBeNull()
    expect(deps.email.sent).toHaveLength(2)
  })

  it('e-mail que já é membro → already_member, sem convite nem e-mail', async () => {
    const { deps, companyId, owner, useCase } = await setup()
    await seedPerson(deps, { companyId, name: 'Bia', role: 'member' })

    await expect(
      useCase.execute({
        actor: owner.actor,
        email: ' BIA@x.com ',
        role: 'member',
        projectIds: [],
      }),
    ).rejects.toMatchObject({ code: 'already_member' })
    expect(deps.invites.items.size).toBe(0)
    expect(deps.email.sent).toHaveLength(0)
  })
})
