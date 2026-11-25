import { AuthError } from '../../domain/errors.ts'
import {
  addHours,
  EMAIL_VERIFICATION_TTL_HOURS,
} from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class ResendEmailVerification {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: { userId: string }): Promise<void> {
    const user = await this.deps.users.findById(input.userId)
    if (!user) throw new AuthError('not_found', 'Usuário não encontrado.')
    if (user.emailVerifiedAt) return

    const now = this.deps.clock.now()
    await this.deps.verificationTokens.invalidateActive(
      user.id,
      'email_verification',
      now,
    )
    const token = this.deps.secureTokens.generate()
    await this.deps.verificationTokens.create({
      id: this.deps.ids.next(),
      userId: user.id,
      purpose: 'email_verification',
      tokenHash: this.deps.digest.digest(token),
      expiresAt: addHours(now, EMAIL_VERIFICATION_TTL_HOURS),
      usedAt: null,
    })
    await this.deps.email.sendEmailVerification(user.email, {
      name: user.name,
      token,
    })
  }
}
