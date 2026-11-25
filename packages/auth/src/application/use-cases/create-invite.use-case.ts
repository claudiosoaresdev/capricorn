import { subject } from '@casl/ability'

import { defineAbilityForPerson, type PersonContext } from '@capricorn/authz'

import { AuthError } from '../../domain/errors.ts'
import {
  addDays,
  INVITE_TTL_DAYS,
  normalizeEmail,
} from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export interface CreateInviteInput {
  actor: PersonContext
  email: string
  role: 'admin' | 'member'
  projectIds: string[]
}

export class CreateInvite {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: CreateInviteInput): Promise<{ inviteId: string }> {
    const { actor } = input
    const { users, companies, memberships, invites } = this.deps
    const ability = defineAbilityForPerson(actor)
    if (!ability.can('create', subject('Invite', { role: input.role }))) {
      throw new AuthError('forbidden', 'Você não pode convidar pessoas.')
    }
    const inviter = await users.findById(actor.userId)
    if (!inviter) throw new AuthError('not_found', 'Usuário não encontrado.')
    if (!inviter.emailVerifiedAt) {
      throw new AuthError(
        'email_not_verified',
        'Confirme seu e-mail antes de convidar pessoas.',
      )
    }
    const company = await companies.findById(actor.companyId)
    if (!company) throw new AuthError('not_found', 'Empresa não encontrada.')
    // Só projetos desta empresa: o id vem do corpo e viraria vínculo com projeto alheio no aceite.
    const projectIds = [...new Set(input.projectIds)]
    const known = await companies.findProjectIds(company.id, projectIds)
    if (known.length !== projectIds.length) {
      throw new AuthError('not_found', 'Projeto não encontrado.')
    }

    const email = normalizeEmail(input.email)
    if (await memberships.findByEmailAndCompany(email, company.id)) {
      throw new AuthError(
        'already_member',
        'Essa pessoa já faz parte da empresa.',
      )
    }

    const now = this.deps.clock.now()
    await invites.invalidatePending(company.id, email, now)
    const token = this.deps.secureTokens.generate()
    const inviteId = this.deps.ids.next()
    await invites.create({
      id: inviteId,
      companyId: company.id,
      email,
      role: input.role,
      projectIds,
      tokenHash: this.deps.digest.digest(token),
      invitedById: inviter.id,
      expiresAt: addDays(now, INVITE_TTL_DAYS),
      acceptedAt: null,
      revokedAt: null,
    })
    await this.deps.email.sendInvite(email, {
      inviterName: inviter.name,
      companyName: company.name,
      role: input.role,
      token,
    })
    await this.deps.audit.record({
      companyId: company.id,
      actorType: 'person',
      actorId: inviter.id,
      action: 'invite.created',
      subjectType: 'invite',
      subjectId: inviteId,
      outcome: 'success',
      metadata: { email, role: input.role },
    })
    return { inviteId }
  }
}
