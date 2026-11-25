import { describe, expect, it } from 'vitest'

import { addDays } from '../../domain/policies.ts'
import {
  createInMemoryAuthDeps,
  seedCompany,
  seedPerson,
} from '../../testing.ts'
import { CreateInvite } from './create-invite.use-case.ts'
import { ListInvites } from './list-invites.use-case.ts'
import { RevokeInvite } from './revoke-invite.use-case.ts'

async function setup() {
  const deps = createInMemoryAuthDeps()
  const companyId = await seedCompany(deps)
  const owner = await seedPerson(deps, {
    companyId,
    name: 'Dono',
    role: 'owner',
  })
  deps.companies.projects.set('p1', companyId)
  return { deps, companyId, owner, useCase: new ListInvites(deps) }
}

describe('ListInvites', () => {
  it('lista só pendentes, sem expor o hash do token', async () => {
    const { deps, owner, useCase } = await setup()
    const create = new CreateInvite(deps)
    const kept = await create.execute({
      actor: owner.actor,
      email: 'bia@x.com',
      role: 'admin',
      projectIds: ['p1'],
    })
    const revoked = await create.execute({
      actor: owner.actor,
      email: 'caio@x.com',
      role: 'member',
      projectIds: [],
    })
    await new RevokeInvite(deps).execute({
      actor: owner.actor,
      inviteId: revoked.inviteId,
    })

    const list = await useCase.execute({ actor: owner.actor })

    expect(list).toEqual([
      {
        inviteId: kept.inviteId,
        email: 'bia@x.com',
        role: 'admin',
        projectIds: ['p1'],
        expiresAt: addDays(deps.clock.now(), 7),
      },
    ])
  })

  it('membro não lista', async () => {
    const { deps, companyId, useCase } = await setup()
    const member = await seedPerson(deps, {
      companyId,
      name: 'Mia',
      role: 'member',
    })

    await expect(
      useCase.execute({ actor: member.actor }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })
})
