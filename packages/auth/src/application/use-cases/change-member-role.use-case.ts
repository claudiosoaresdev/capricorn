import { subject } from '@casl/ability'

import {
  defineAbilityForPerson,
  type PersonContext,
  type Role,
} from '@capricorn/authz'

import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class ChangeMemberRole {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: {
    actor: PersonContext
    membershipId: string
    role: Role
  }): Promise<void> {
    const { actor } = input
    const { memberships } = this.deps
    const target = await memberships.findById(input.membershipId)
    if (!target || target.companyId !== actor.companyId) {
      throw new AuthError('not_found', 'Vínculo não encontrado.')
    }

    // Vale tanto para o papel atual do alvo quanto para o novo: Admin não mexe em Dono
    // nem promove ninguém a Dono.
    const ability = defineAbilityForPerson(actor)
    if (
      !ability.can('update', subject('Membership', { ...target })) ||
      !ability.can(
        'update',
        subject('Membership', { ...target, role: input.role }),
      )
    ) {
      throw new AuthError('forbidden', 'Você não pode alterar este vínculo.')
    }
    // A checagem do último Dono é atômica no repositório: duas trocas simultâneas não
    // conseguem, cada uma, ver o outro Dono e deixar a empresa sem nenhum.
    if (!(await memberships.updateRoleUnlessLastOwner(target.id, input.role))) {
      throw new AuthError(
        'last_owner',
        'A empresa precisa ter ao menos um Dono.',
      )
    }

    await this.deps.audit.record({
      companyId: target.companyId,
      actorType: 'person',
      actorId: actor.userId,
      action: 'membership.role_changed',
      subjectType: 'membership',
      subjectId: target.id,
      outcome: 'success',
      metadata: { from: target.role, to: input.role },
    })
  }
}
