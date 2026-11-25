import {
  addHours,
  normalizeEmail,
  PASSWORD_RESET_TTL_HOURS,
} from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class ForgotPassword {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  /** Nunca revela se o e-mail tem conta: sem conta, resolve sem fazer nada. */
  async execute(input: { email: string }): Promise<void> {
    const user = await this.deps.users.findByEmail(normalizeEmail(input.email))
    if (!user) return

    const now = this.deps.clock.now()
    await this.deps.verificationTokens.invalidateActive(
      user.id,
      'password_reset',
      now,
    )
    const token = this.deps.secureTokens.generate()
    await this.deps.verificationTokens.create({
      id: this.deps.ids.next(),
      userId: user.id,
      purpose: 'password_reset',
      tokenHash: this.deps.digest.digest(token),
      expiresAt: addHours(now, PASSWORD_RESET_TTL_HOURS),
      usedAt: null,
    })
    await this.deps.email.sendPasswordReset(user.email, {
      name: user.name,
      token,
    })
    await this.deps.audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.password_reset_requested',
      subjectType: 'user',
      subjectId: user.id,
      outcome: 'success',
    })
  }
}
