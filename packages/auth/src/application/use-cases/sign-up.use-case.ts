import {
  addHours,
  EMAIL_VERIFICATION_TTL_HOURS,
  normalizeEmail,
  validatePassword,
} from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export interface SignUpInput {
  name: string
  email: string
  password: string
}

export class SignUp {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: SignUpInput): Promise<void> {
    const { users, verificationTokens, passwords, secureTokens, digest } =
      this.deps
    const email = normalizeEmail(input.email)
    validatePassword(input.password)

    const existing = await users.findByEmail(email)
    if (existing) {
      // Gasta o mesmo hash do cadastro novo: o tempo de resposta não revela a conta.
      await passwords.hash(input.password)
      await this.notifyAccountExists(email, existing.name)
      return
    }

    const now = this.deps.clock.now()
    const user = {
      id: this.deps.ids.next(),
      email,
      name: input.name,
      passwordHash: await passwords.hash(input.password),
      emailVerifiedAt: null,
      passwordChangedAt: null,
      createdAt: now,
    }
    try {
      await users.create(user)
    } catch (error) {
      // Cadastro concorrente: o outro pedido criou a conta primeiro.
      const winner = await users.findByEmail(email)
      if (!winner) throw error
      await this.notifyAccountExists(email, winner.name)
      return
    }

    const token = secureTokens.generate()
    await verificationTokens.create({
      id: this.deps.ids.next(),
      userId: user.id,
      purpose: 'email_verification',
      tokenHash: digest.digest(token),
      expiresAt: addHours(now, EMAIL_VERIFICATION_TTL_HOURS),
      usedAt: null,
    })
    await this.deps.email.sendEmailVerification(email, {
      name: user.name,
      token,
    })
    await this.deps.audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.signup',
      subjectType: 'user',
      subjectId: user.id,
      outcome: 'success',
    })
  }

  private async notifyAccountExists(
    email: string,
    name: string,
  ): Promise<void> {
    await this.deps.email.sendAccountAlreadyExists(email, { name })
  }
}
