import { createMongoAbility } from '@casl/ability'
import { describe, expect, it, vi } from 'vitest'

import { defineAbilityForPerson, type PersonAbility } from '@capricorn/authz'

import {
  createInMemoryAuthDeps,
  seedCompany,
  seedPerson,
} from '../../testing.ts'
import { ListMembers } from './list-members.use-case.ts'

vi.mock('@capricorn/authz', async (importOriginal) => {
  const original = await importOriginal<typeof import('@capricorn/authz')>()
  return {
    ...original,
    defineAbilityForPerson: vi.fn(original.defineAbilityForPerson),
  }
})

describe('ListMembers', () => {
  it('lista os vínculos da empresa com nome, e-mail e isYou; Membro também lê', async () => {
    const deps = createInMemoryAuthDeps()
    const companyId = await seedCompany(deps)
    const owner = await seedPerson(deps, {
      companyId,
      name: 'Dono',
      role: 'owner',
    })
    const member = await seedPerson(deps, {
      companyId,
      name: 'Mia',
      role: 'member',
      projectIds: ['p1'],
    })
    await seedPerson(deps, {
      companyId: 'outra',
      name: 'Zed',
      role: 'owner',
    })

    const list = await new ListMembers(deps).execute({ actor: member.actor })

    expect(list).toEqual([
      {
        membershipId: owner.membership.id,
        name: 'Dono',
        email: 'dono@x.com',
        role: 'owner',
        projectIds: [],
        isYou: false,
      },
      {
        membershipId: member.membership.id,
        name: 'Mia',
        email: 'mia@x.com',
        role: 'member',
        projectIds: ['p1'],
        isYou: true,
      },
    ])
  })

  it('ignora vínculo cujo usuário não existe mais', async () => {
    const deps = createInMemoryAuthDeps()
    const companyId = await seedCompany(deps)
    const owner = await seedPerson(deps, {
      companyId,
      name: 'Dono',
      role: 'owner',
    })
    await deps.memberships.create({
      id: 'orfao',
      userId: 'sumiu',
      companyId,
      role: 'member',
      projectIds: [],
    })

    const list = await new ListMembers(deps).execute({ actor: owner.actor })

    expect(list.map((m) => m.membershipId)).toEqual([owner.membership.id])
  })

  it('sem permissão de leitura → forbidden', async () => {
    const deps = createInMemoryAuthDeps()
    const companyId = await seedCompany(deps)
    const owner = await seedPerson(deps, {
      companyId,
      name: 'Dono',
      role: 'owner',
    })
    // Nenhum papel atual perde `read Membership`; simula uma ability sem regras.
    vi.mocked(defineAbilityForPerson).mockReturnValueOnce(
      createMongoAbility([]) as PersonAbility,
    )

    await expect(
      new ListMembers(deps).execute({ actor: owner.actor }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })
})
