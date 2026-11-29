import type { MongoAbility } from '@casl/ability'
import { AbilityBuilder, createMongoAbility } from '@casl/ability'

import type { PersonAbility, PersonContext } from './types.ts'

// No CASL a regra posterior vence: os vetos (`cannot`) vêm depois das permissões.
export function defineAbilityForPerson(ctx: PersonContext): PersonAbility {
  // Builder sem tipagem de condições: `PersonAbility` é estrito nos sujeitos, mas as regras
  // usam condições Mongo ($in, igualdade) e o sujeito `all` do Dono.
  const { can, cannot, build } = new AbilityBuilder<MongoAbility>(
    createMongoAbility,
  )

  if (ctx.role === 'owner') {
    can('manage', 'all')
  } else if (ctx.role === 'admin') {
    can(['read', 'update'], 'Company')
    can(['create', 'read', 'delete'], 'Project')
    can('manage', 'ProjectMember')
    can(['approve', 'reject'], 'Approval')
    can(['create', 'revoke'], 'Invite')
    can(['read', 'update', 'delete'], 'Membership')
    can(['hire', 'update'], 'Agent')
    can('lock', 'Rank')
    can('choose', 'Legend')
    can(['create', 'revoke', 'read'], 'PermissionException')
    can(['update', 'read'], 'ProjectRankRestriction')
    can('update', 'Budget')
    can('read', 'AuditLog')
    can('update', 'ModelRankTable')
    can(['create', 'update'], ['Team', 'Squad'])

    cannot('create', 'Invite', { role: 'owner' })
    cannot(['update', 'delete'], 'Membership', { role: 'owner' })
  } else {
    can('read', 'Company')
    can('read', 'Project', { id: { $in: [...ctx.projectIds] } })
    can(['approve', 'reject'], 'Approval', {
      projectId: { $in: [...ctx.projectIds] },
    })
    can('read', ['Membership', 'ProjectRankRestriction', 'PermissionException'])
  }

  return build() as PersonAbility
}
