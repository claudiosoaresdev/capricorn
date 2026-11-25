import { defineAbilityForPerson, type PersonContext } from '@capricorn/authz'

import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export interface PendingInvite {
  inviteId: string
  email: string
  role: 'admin' | 'member'
  projectIds: string[]
  expiresAt: Date
}

export class ListInvites {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: { actor: PersonContext }): Promise<PendingInvite[]> {
    const { actor } = input
    if (!defineAbilityForPerson(actor).can('create', 'Invite')) {
      throw new AuthError('forbidden', 'Você não pode ver os convites.')
    }
    const pending = await this.deps.invites.listPending(
      actor.companyId,
      this.deps.clock.now(),
    )
    return pending.map((invite) => ({
      inviteId: invite.id,
      email: invite.email,
      role: invite.role,
      projectIds: invite.projectIds,
      expiresAt: invite.expiresAt,
    }))
  }
}
