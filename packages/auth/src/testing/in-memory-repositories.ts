import type { Role } from '@capricorn/authz'

import type { CompanyRepository } from '../application/ports/company-repository.port.ts'
import type { InviteRepository } from '../application/ports/invite-repository.port.ts'
import type { MembershipRepository } from '../application/ports/membership-repository.port.ts'
import type { PairingCodeRepository } from '../application/ports/pairing-code-repository.port.ts'
import type { RefreshTokenRepository } from '../application/ports/refresh-token-repository.port.ts'
import type { SessionRepository } from '../application/ports/session-repository.port.ts'
import type { UserRepository } from '../application/ports/user-repository.port.ts'
import type { VerificationTokenRepository } from '../application/ports/verification-token-repository.port.ts'
import type {
  Company,
  Invite,
  Membership,
  PairingCode,
  RefreshToken,
  Session,
  SessionRevokedReason,
  User,
  VerificationToken,
} from '../domain/entities.ts'
import { isExpired, normalizeEmail } from '../domain/policies.ts'

/** Cópia rasa (arrays inclusos): mutar o retorno não altera o estado, como num banco real. */
function clone<T extends object>(value: T): T {
  const copy = { ...value } as Record<string, unknown>
  for (const [key, field] of Object.entries(copy)) {
    if (Array.isArray(field)) copy[key] = [...field]
  }
  return copy as T
}

function cloneOrNull<T extends object>(value: T | undefined): T | null {
  return value ? clone(value) : null
}

export class InMemoryUserRepository implements UserRepository {
  readonly items = new Map<string, User>()

  findById(id: string): Promise<User | null> {
    return Promise.resolve(cloneOrNull(this.items.get(id)))
  }

  findByEmail(email: string): Promise<User | null> {
    const wanted = normalizeEmail(email)
    for (const user of this.items.values()) {
      if (user.email === wanted) return Promise.resolve(clone(user))
    }
    return Promise.resolve(null)
  }

  create(user: User): Promise<void> {
    this.items.set(user.id, { ...user })
    return Promise.resolve()
  }

  update(
    id: string,
    patch: Partial<
      Pick<
        User,
        'name' | 'passwordHash' | 'emailVerifiedAt' | 'passwordChangedAt'
      >
    >,
  ): Promise<void> {
    const user = this.items.get(id)
    if (user) this.items.set(id, { ...user, ...patch })
    return Promise.resolve()
  }
}

export class InMemorySessionRepository implements SessionRepository {
  readonly items = new Map<string, Session>()

  create(session: Session): Promise<void> {
    this.items.set(session.id, { ...session })
    return Promise.resolve()
  }

  findById(id: string): Promise<Session | null> {
    return Promise.resolve(cloneOrNull(this.items.get(id)))
  }

  touch(id: string, at: Date): Promise<void> {
    const session = this.items.get(id)
    if (session) this.items.set(id, { ...session, lastUsedAt: at })
    return Promise.resolve()
  }

  revoke(id: string, reason: SessionRevokedReason, at: Date): Promise<void> {
    const session = this.items.get(id)
    if (session && session.revokedAt === null) {
      this.items.set(id, { ...session, revokedAt: at, revokedReason: reason })
    }
    return Promise.resolve()
  }

  revokeAllForUser(
    userId: string,
    reason: SessionRevokedReason,
    at: Date,
    exceptSessionId?: string,
  ): Promise<void> {
    for (const session of this.items.values()) {
      if (
        session.userId === userId &&
        session.id !== exceptSessionId &&
        session.revokedAt === null
      ) {
        this.items.set(session.id, {
          ...session,
          revokedAt: at,
          revokedReason: reason,
        })
      }
    }
    return Promise.resolve()
  }

  listActiveForUser(userId: string, now: Date): Promise<Session[]> {
    return Promise.resolve(
      [...this.items.values()]
        .filter(
          (session) =>
            session.userId === userId &&
            session.revokedAt === null &&
            !isExpired(session.absoluteExpiresAt, now),
        )
        .map((session) => clone(session)),
    )
  }

  rename(id: string, deviceName: string): Promise<void> {
    const session = this.items.get(id)
    if (session) this.items.set(id, { ...session, deviceName })
    return Promise.resolve()
  }
}

export class InMemoryRefreshTokenRepository implements RefreshTokenRepository {
  readonly items = new Map<string, RefreshToken>()

  create(token: RefreshToken): Promise<void> {
    this.items.set(token.id, { ...token })
    return Promise.resolve()
  }

  findByHash(tokenHash: string): Promise<RefreshToken | null> {
    for (const token of this.items.values()) {
      if (token.tokenHash === tokenHash) return Promise.resolve(clone(token))
    }
    return Promise.resolve(null)
  }

  markUsed(id: string, at: Date, replacedById: string): Promise<boolean> {
    const token = this.items.get(id)
    if (!token || token.usedAt !== null) return Promise.resolve(false)
    this.items.set(id, { ...token, usedAt: at, replacedById })
    return Promise.resolve(true)
  }
}

export class InMemoryVerificationTokenRepository implements VerificationTokenRepository {
  readonly items = new Map<string, VerificationToken>()

  create(token: VerificationToken): Promise<void> {
    this.items.set(token.id, { ...token })
    return Promise.resolve()
  }

  findByHash(tokenHash: string): Promise<VerificationToken | null> {
    for (const token of this.items.values()) {
      if (token.tokenHash === tokenHash) return Promise.resolve(clone(token))
    }
    return Promise.resolve(null)
  }

  markUsed(id: string, at: Date): Promise<boolean> {
    const token = this.items.get(id)
    if (!token || token.usedAt !== null) return Promise.resolve(false)
    this.items.set(id, { ...token, usedAt: at })
    return Promise.resolve(true)
  }

  invalidateActive(
    userId: string,
    purpose: VerificationToken['purpose'],
    at: Date,
  ): Promise<void> {
    for (const token of this.items.values()) {
      if (
        token.userId === userId &&
        token.purpose === purpose &&
        token.usedAt === null
      ) {
        this.items.set(token.id, { ...token, usedAt: at })
      }
    }
    return Promise.resolve()
  }
}

export class InMemoryPairingCodeRepository implements PairingCodeRepository {
  readonly items = new Map<string, PairingCode>()

  create(code: PairingCode): Promise<void> {
    this.items.set(code.id, { ...code })
    return Promise.resolve()
  }

  findById(id: string): Promise<PairingCode | null> {
    return Promise.resolve(cloneOrNull(this.items.get(id)))
  }

  findByHash(codeHash: string): Promise<PairingCode | null> {
    for (const code of this.items.values()) {
      if (code.codeHash === codeHash) return Promise.resolve(clone(code))
    }
    return Promise.resolve(null)
  }

  markUsed(id: string, at: Date, createdSessionId: string): Promise<boolean> {
    const code = this.items.get(id)
    if (!code || code.usedAt !== null) return Promise.resolve(false)
    this.items.set(id, { ...code, usedAt: at, createdSessionId })
    return Promise.resolve(true)
  }
}

export class InMemoryInviteRepository implements InviteRepository {
  readonly items = new Map<string, Invite>()

  create(invite: Invite): Promise<void> {
    this.items.set(invite.id, { ...invite })
    return Promise.resolve()
  }

  findById(id: string): Promise<Invite | null> {
    return Promise.resolve(cloneOrNull(this.items.get(id)))
  }

  findByHash(tokenHash: string): Promise<Invite | null> {
    for (const invite of this.items.values()) {
      if (invite.tokenHash === tokenHash) return Promise.resolve(clone(invite))
    }
    return Promise.resolve(null)
  }

  listPending(companyId: string, now: Date): Promise<Invite[]> {
    return Promise.resolve(
      [...this.items.values()]
        .filter(
          (invite) =>
            invite.companyId === companyId &&
            invite.acceptedAt === null &&
            invite.revokedAt === null &&
            !isExpired(invite.expiresAt, now),
        )
        .map((invite) => clone(invite)),
    )
  }

  revoke(id: string, at: Date): Promise<void> {
    const invite = this.items.get(id)
    if (invite) this.items.set(id, { ...invite, revokedAt: at })
    return Promise.resolve()
  }

  markAccepted(id: string, at: Date): Promise<void> {
    const invite = this.items.get(id)
    if (invite) this.items.set(id, { ...invite, acceptedAt: at })
    return Promise.resolve()
  }

  invalidatePending(companyId: string, email: string, at: Date): Promise<void> {
    const wanted = normalizeEmail(email)
    for (const invite of this.items.values()) {
      if (
        invite.companyId === companyId &&
        invite.email === wanted &&
        invite.acceptedAt === null &&
        invite.revokedAt === null
      ) {
        this.items.set(invite.id, { ...invite, revokedAt: at })
      }
    }
    return Promise.resolve()
  }
}

export class InMemoryMembershipRepository implements MembershipRepository {
  readonly items = new Map<string, Membership>()

  /** Usado por `findByEmailAndCompany` para resolver o e-mail de cada usuário. */
  private readonly users: UserRepository

  constructor(users: UserRepository) {
    this.users = users
  }

  findById(id: string): Promise<Membership | null> {
    return Promise.resolve(cloneOrNull(this.items.get(id)))
  }

  findByUserAndCompany(
    userId: string,
    companyId: string,
  ): Promise<Membership | null> {
    for (const m of this.items.values()) {
      if (m.userId === userId && m.companyId === companyId) {
        return Promise.resolve(clone(m))
      }
    }
    return Promise.resolve(null)
  }

  async findByEmailAndCompany(
    email: string,
    companyId: string,
  ): Promise<Membership | null> {
    const user = await this.users.findByEmail(email)
    if (!user) return null
    return this.findByUserAndCompany(user.id, companyId)
  }

  listForUser(userId: string): Promise<Membership[]> {
    return Promise.resolve(
      [...this.items.values()]
        .filter((m) => m.userId === userId)
        .map((m) => clone(m)),
    )
  }

  listByCompany(companyId: string): Promise<Membership[]> {
    return Promise.resolve(
      [...this.items.values()]
        .filter((m) => m.companyId === companyId)
        .map((m) => clone(m)),
    )
  }

  create(membership: Membership): Promise<void> {
    this.items.set(membership.id, {
      ...membership,
      projectIds: [...membership.projectIds],
    })
    return Promise.resolve()
  }

  updateRole(id: string, role: Role): Promise<void> {
    const membership = this.items.get(id)
    if (membership) this.items.set(id, { ...membership, role })
    return Promise.resolve()
  }

  remove(id: string): Promise<void> {
    this.items.delete(id)
    return Promise.resolve()
  }

  countOwners(companyId: string): Promise<number> {
    return Promise.resolve(
      [...this.items.values()].filter(
        (m) => m.companyId === companyId && m.role === 'owner',
      ).length,
    )
  }
}

export class InMemoryCompanyRepository implements CompanyRepository {
  readonly items = new Map<string, Company>()
  /** Ids dos agentes Capri criados junto com cada empresa. */
  readonly capriAgentIds = new Map<string, string>()

  private readonly memberships: MembershipRepository

  constructor(memberships: MembershipRepository) {
    this.memberships = memberships
  }

  findById(id: string): Promise<Company | null> {
    return Promise.resolve(cloneOrNull(this.items.get(id)))
  }

  async createWithOwnerAndCapri(input: {
    company: Company
    ownerMembership: Membership
    capriAgentId: string
  }): Promise<void> {
    this.items.set(input.company.id, { ...input.company })
    this.capriAgentIds.set(input.company.id, input.capriAgentId)
    await this.memberships.create(input.ownerMembership)
  }
}
