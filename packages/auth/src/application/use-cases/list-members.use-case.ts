import {
  defineAbilityForPerson,
  type PersonContext,
  type Role,
} from '@capricorn/authz'

import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export interface MemberSummary {
  membershipId: string
  name: string
  email: string
  role: Role
  projectIds: string[]
  isYou: boolean
}

export class ListMembers {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: { actor: PersonContext }): Promise<MemberSummary[]> {
    const { actor } = input
    if (!defineAbilityForPerson(actor).can('read', 'Membership')) {
      throw new AuthError('forbidden', 'Você não pode ver os membros.')
    }
    const members: MemberSummary[] = []
    for (const membership of await this.deps.memberships.listByCompany(
      actor.companyId,
    )) {
      const user = await this.deps.users.findById(membership.userId)
      if (!user) continue
      members.push({
        membershipId: membership.id,
        name: user.name,
        email: user.email,
        role: membership.role,
        projectIds: membership.projectIds,
        isYou: user.id === actor.userId,
      })
    }
    return members
  }
}
