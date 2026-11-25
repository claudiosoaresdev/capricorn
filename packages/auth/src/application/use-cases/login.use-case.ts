import type { Session, TokenPair } from '../../domain/entities.ts'
import { AuthError } from '../../domain/errors.ts'
import {
  addDays,
  normalizeEmail,
  SESSION_ABSOLUTE_TTL_DAYS,
} from '../../domain/policies.ts'
import { issueTokenPair } from '../issue-token-pair.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

/**
 * Hash bcrypt (custo 12) de uma senha descartável. Conferido quando o e-mail não existe,
 * para que a resposta leve o mesmo tempo que uma senha errada.
 */
const DUMMY_PASSWORD_HASH =
  '$2b$12$Hkv8pqovgjyMHcN7tYYPiOcpiWS/exhzpgTPHKxGVb2IsS/bnlC3a'

export interface LoginInput {
  email: string
  password: string
  deviceName: string
  ip?: string
}

export class Login {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: LoginInput): Promise<TokenPair> {
    const { users, passwords, sessions, audit } = this.deps
    const user = await users.findByEmail(normalizeEmail(input.email))
    const matches = await passwords.verify(
      input.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    )
    if (!user || !matches) {
      await audit.record({
        actorType: 'person',
        actorId: user?.id,
        action: 'auth.login',
        outcome: 'denied',
        metadata: { reason: 'invalid_credentials' },
        ip: input.ip,
      })
      throw new AuthError('invalid_credentials', 'E-mail ou senha incorretos.')
    }

    const now = this.deps.clock.now()
    const session: Session = {
      id: this.deps.ids.next(),
      userId: user.id,
      deviceName: input.deviceName.trim(),
      deviceKind: 'desktop',
      createdAt: now,
      lastUsedAt: now,
      absoluteExpiresAt: addDays(now, SESSION_ABSOLUTE_TTL_DAYS),
      revokedAt: null,
      revokedReason: null,
    }
    await sessions.create(session)
    const pair = await issueTokenPair(this.deps, session, now)
    await audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.login',
      subjectType: 'session',
      subjectId: session.id,
      outcome: 'success',
      ip: input.ip,
    })
    return pair
  }
}
