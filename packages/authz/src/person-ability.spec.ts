import { subject } from '@casl/ability'
import { describe, expect, it } from 'vitest'

import { defineAbilityForPerson } from './person-ability.ts'
import type {
  PersonAction,
  PersonContext,
  PersonSubject,
  Role,
} from './types.ts'

function person(role: Role, projectIds: string[] = ['p1']): PersonContext {
  return {
    kind: 'person',
    userId: 'u1',
    companyId: 'c1',
    role,
    projectIds,
  }
}

// Sujeitos com condição precisam de uma instância; os demais usam o tipo puro.
function target(type: PersonSubject) {
  switch (type) {
    case 'Project':
      return subject('Project', { id: 'p1' })
    case 'Approval':
      return subject('Approval', { projectId: 'p1' })
    case 'Invite':
      return subject('Invite', { role: 'member' })
    case 'Membership':
      return subject('Membership', { role: 'member' })
    default:
      return type
  }
}

// [ação, sujeito, Dono, Admin, Membro] — tabela 6.2 do spec.
type Rule = [PersonAction, PersonSubject, boolean, boolean, boolean]

const table: Rule[] = [
  ['manage', 'Billing', true, false, false],
  ['read', 'Billing', true, false, false],
  ['read', 'Company', true, true, true],
  ['update', 'Company', true, true, false],
  ['create', 'Project', true, true, false],
  ['delete', 'Project', true, true, false],
  ['read', 'Project', true, true, true],
  ['manage', 'ProjectMember', true, true, false],
  ['approve', 'Approval', true, true, true],
  ['reject', 'Approval', true, true, true],
  ['create', 'Invite', true, true, false],
  ['revoke', 'Invite', true, true, false],
  ['read', 'Membership', true, true, true],
  ['update', 'Membership', true, true, false],
  ['delete', 'Membership', true, true, false],
  ['hire', 'Agent', true, true, false],
  ['update', 'Agent', true, true, false],
  ['lock', 'Rank', true, true, false],
  ['choose', 'Legend', true, true, false],
  ['create', 'PermissionException', true, true, false],
  ['revoke', 'PermissionException', true, true, false],
  ['read', 'PermissionException', true, true, true],
  ['update', 'ProjectRankRestriction', true, true, false],
  ['read', 'ProjectRankRestriction', true, true, true],
  ['update', 'Budget', true, true, false],
  ['read', 'AuditLog', true, true, false],
  ['update', 'ModelRankTable', true, true, false],
]

const cases = table.flatMap(([action, type, owner, admin, member]) => {
  const expectations: [Role, boolean][] = [
    ['owner', owner],
    ['admin', admin],
    ['member', member],
  ]

  return expectations.map(
    ([role, expected]) => [role, action, type, expected] as const,
  )
})

describe('defineAbilityForPerson', () => {
  it.each(cases)('%s · %s %s → %s', (role, action, type, expected) => {
    const ability = defineAbilityForPerson(person(role))

    expect(ability.can(action, target(type))).toBe(expected)
  })

  it('membro lê só projeto de que é membro', () => {
    const ability = defineAbilityForPerson(person('member', ['p1']))

    expect(ability.can('read', subject('Project', { id: 'p1' }))).toBe(true)
    expect(ability.can('read', subject('Project', { id: 'p2' }))).toBe(false)
  })

  it('membro aprova só nos seus projetos', () => {
    const ability = defineAbilityForPerson(person('member', ['p1']))

    expect(
      ability.can('approve', subject('Approval', { projectId: 'p1' })),
    ).toBe(true)
    expect(
      ability.can('approve', subject('Approval', { projectId: 'p2' })),
    ).toBe(false)
    expect(
      ability.can('reject', subject('Approval', { projectId: 'p2' })),
    ).toBe(false)
  })

  it('admin não altera nem remove Dono', () => {
    const admin = defineAbilityForPerson(person('admin'))

    expect(admin.can('update', subject('Membership', { role: 'owner' }))).toBe(
      false,
    )
    expect(admin.can('delete', subject('Membership', { role: 'owner' }))).toBe(
      false,
    )
    expect(admin.can('update', subject('Membership', { role: 'member' }))).toBe(
      true,
    )
    expect(admin.can('delete', subject('Membership', { role: 'member' }))).toBe(
      true,
    )
  })

  it('Dono altera e remove outro Dono', () => {
    const owner = defineAbilityForPerson(person('owner'))

    expect(owner.can('update', subject('Membership', { role: 'owner' }))).toBe(
      true,
    )
    expect(owner.can('delete', subject('Membership', { role: 'owner' }))).toBe(
      true,
    )
  })

  it('membro sem projetos não lê projeto nem aprova nada', () => {
    const member = defineAbilityForPerson(person('member', []))

    expect(member.can('read', subject('Project', { id: 'p1' }))).toBe(false)
    expect(
      member.can('approve', subject('Approval', { projectId: 'p1' })),
    ).toBe(false)
  })

  it('admin não convida Dono', () => {
    const admin = defineAbilityForPerson(person('admin'))

    expect(admin.can('create', subject('Invite', { role: 'owner' }))).toBe(
      false,
    )
    expect(admin.can('create', subject('Invite', { role: 'admin' }))).toBe(true)
    expect(
      defineAbilityForPerson(person('owner')).can(
        'create',
        subject('Invite', { role: 'owner' }),
      ),
    ).toBe(true)
  })

  it('admin não mexe em cobrança', () => {
    expect(
      defineAbilityForPerson(person('admin')).can('manage', 'Billing'),
    ).toBe(false)
    expect(
      defineAbilityForPerson(person('owner')).can('manage', 'Billing'),
    ).toBe(true)
  })

  it('membro não lê Histórico', () => {
    expect(
      defineAbilityForPerson(person('member')).can('read', 'AuditLog'),
    ).toBe(false)
  })

  it('(rev.) membro lê Pessoas só para leitura', () => {
    const member = defineAbilityForPerson(person('member'))

    expect(member.can('read', 'Membership')).toBe(true)
    expect(member.can('update', 'Membership')).toBe(false)
  })

  it('(rev.) membro lê permissões dos agentes sem alterá-las', () => {
    const member = defineAbilityForPerson(person('member'))

    expect(member.can('read', 'ProjectRankRestriction')).toBe(true)
    expect(member.can('read', 'PermissionException')).toBe(true)
    expect(member.can('update', 'ProjectRankRestriction')).toBe(false)
    expect(member.can('create', 'PermissionException')).toBe(false)
    expect(member.can('revoke', 'PermissionException')).toBe(false)
  })

  it('admin can create and update Team and Squad', () => {
    const admin = defineAbilityForPerson(person('admin'))

    expect(admin.can('create', 'Team')).toBe(true)
    expect(admin.can('update', 'Team')).toBe(true)
    expect(admin.can('create', 'Squad')).toBe(true)
    expect(admin.can('update', 'Squad')).toBe(true)
  })

  it('member cannot create Team nor update Squad', () => {
    const member = defineAbilityForPerson(person('member'))

    expect(member.can('create', 'Team')).toBe(false)
    expect(member.can('update', 'Squad')).toBe(false)
  })

  it('owner can update Squad', () => {
    expect(defineAbilityForPerson(person('owner')).can('update', 'Squad')).toBe(
      true,
    )
  })
})
