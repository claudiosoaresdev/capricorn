import { AuthError } from '../../domain/errors.ts'
import { isExpired, validatePassword } from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class ResetPassword {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: { token: string; newPassword: string }): Promise<void> {
    const { verificationTokens, users, sessions, clock } = this.deps
    validatePassword(input.newPassword)
    const now = clock.now()
    const stored = await verificationTokens.findByHash(
      this.deps.digest.digest(input.token),
    )
    if (
      !stored ||
      stored.purpose !== 'password_reset' ||
      stored.usedAt ||
      isExpired(stored.expiresAt, now)
    ) {
      throw new AuthError('invalid_token', 'Link inválido ou expirado.')
    }
    const user = await users.findById(stored.userId)
    if (!user || !(await verificationTokens.markUsed(stored.id, now))) {
      throw new AuthError('invalid_token', 'Link inválido ou expirado.')
    }

    await users.update(user.id, {
      passwordHash: await this.deps.passwords.hash(input.newPassword),
      passwordChangedAt: now,
      emailVerifiedAt: user.emailVerifiedAt ?? now,
    })
    await sessions.revokeAllForUser(user.id, 'password_reset', now)
    await this.deps.email.sendPasswordChanged(user.email, { name: user.name })
    await this.deps.audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.password_reset',
      subjectType: 'user',
      subjectId: user.id,
      outcome: 'success',
    })
  }
}
