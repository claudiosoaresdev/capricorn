import { subject } from '@casl/ability'

import { defineAbilityForPerson, type PersonContext } from '@capricorn/authz'

import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class RemoveMember {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: {
    actor: PersonContext
    membershipId: string
  }): Promise<void> {
    const { actor } = input
    const { memberships } = this.deps
    const target = await memberships.findById(input.membershipId)
    if (!target || target.companyId !== actor.companyId) {
      throw new AuthError('not_found', 'Vínculo não encontrado.')
    }
    if (
      !defineAbilityForPerson(actor).can(
        'delete',
        subject('Membership', { ...target }),
      )
    ) {
      throw new AuthError('forbidden', 'Você não pode remover este vínculo.')
    }
    if (
      target.role === 'owner' &&
      (await memberships.countOwners(target.companyId)) <= 1
    ) {
      throw new AuthError(
        'last_owner',
        'A empresa precisa ter ao menos um Dono.',
      )
    }

    await memberships.remove(target.id)
    await this.deps.audit.record({
      companyId: target.companyId,
      actorType: 'person',
      actorId: actor.userId,
      action: 'membership.removed',
      subjectType: 'membership',
      subjectId: target.id,
      outcome: 'success',
      metadata: { role: target.role },
    })
  }
}
