import type { PersonContext, Role } from '@capricorn/authz'

import type { AuthDeps } from '../application/ports/auth-deps.port.ts'
import type { Membership, User } from '../domain/entities.ts'

export interface SeededPerson {
  user: User
  membership: Membership
  actor: PersonContext
}

/** Cria a empresa `company-1` (sem membros). */
export async function seedCompany(
  deps: AuthDeps,
  name = 'Acme',
): Promise<string> {
  const id = 'company-1'
  await deps.companies.createWithOwnerAndCapri({
    company: { id, name, createdAt: deps.clock.now() },
    ownerMembership: {
      id: 'seed-owner-membership',
      userId: 'seed-owner-user',
      companyId: id,
      role: 'owner',
      projectIds: [],
    },
    capriAgentId: 'seed-capri',
  })
  await deps.memberships.remove('seed-owner-membership')
  return id
}

/** Cria um usuário com vínculo na empresa e devolve também o `PersonContext` dele. */
export async function seedPerson(
  deps: AuthDeps,
  input: {
    companyId: string
    name: string
    role: Role
    projectIds?: string[]
    verified?: boolean
  },
): Promise<SeededPerson> {
  const now = deps.clock.now()
  const user: User = {
    id: deps.ids.next(),
    email: `${input.name.toLowerCase()}@x.com`,
    name: input.name,
    passwordHash: 'hashed:senha-muito-longa',
    emailVerifiedAt: input.verified === false ? null : now,
    passwordChangedAt: null,
    createdAt: now,
  }
  await deps.users.create(user)
  const membership: Membership = {
    id: deps.ids.next(),
    userId: user.id,
    companyId: input.companyId,
    role: input.role,
    projectIds: input.projectIds ?? [],
  }
  await deps.memberships.create(membership)
  return {
    user,
    membership,
    actor: {
      kind: 'person',
      userId: user.id,
      companyId: input.companyId,
      role: input.role,
      projectIds: membership.projectIds,
    },
  }
}
