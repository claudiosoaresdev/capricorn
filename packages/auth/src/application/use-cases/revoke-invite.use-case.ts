import { defineAbilityForPerson, type PersonContext } from '@capricorn/authz'

import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class RevokeInvite {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: {
    actor: PersonContext
    inviteId: string
  }): Promise<void> {
    const { actor } = input
    if (!defineAbilityForPerson(actor).can('revoke', 'Invite')) {
      throw new AuthError('forbidden', 'Você não pode revogar convites.')
    }
    const invite = await this.deps.invites.findById(input.inviteId)
    if (
      !invite ||
      invite.companyId !== actor.companyId ||
      invite.acceptedAt ||
      invite.revokedAt
    ) {
      throw new AuthError('not_found', 'Convite não encontrado.')
    }
    await this.deps.invites.revoke(invite.id, this.deps.clock.now())
    await this.deps.audit.record({
      companyId: actor.companyId,
      actorType: 'person',
      actorId: actor.userId,
      action: 'invite.revoked',
      subjectType: 'invite',
      subjectId: invite.id,
      outcome: 'success',
    })
  }
}
