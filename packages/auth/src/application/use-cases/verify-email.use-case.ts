import { AuthError } from '../../domain/errors.ts'
import { isExpired } from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class VerifyEmail {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: { token: string }): Promise<void> {
    const { verificationTokens, users, clock } = this.deps
    const now = clock.now()
    const stored = await verificationTokens.findByHash(
      this.deps.digest.digest(input.token),
    )
    if (
      !stored ||
      stored.purpose !== 'email_verification' ||
      stored.usedAt ||
      isExpired(stored.expiresAt, now)
    ) {
      throw new AuthError('invalid_token', 'Link inválido ou expirado.')
    }
    if (!(await verificationTokens.markUsed(stored.id, now))) {
      throw new AuthError('invalid_token', 'Link inválido ou expirado.')
    }

    await users.update(stored.userId, { emailVerifiedAt: now })
    await this.deps.audit.record({
      actorType: 'person',
      actorId: stored.userId,
      action: 'auth.email_verified',
      subjectType: 'user',
      subjectId: stored.userId,
      outcome: 'success',
    })
  }
}
