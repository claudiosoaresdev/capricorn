import type { MfaChallengeResult, TokenPair } from '../../domain/entities.ts'
import { AuthError } from '../../domain/errors.ts'
import { normalizeEmail } from '../../domain/policies.ts'
import { completeFirstFactor } from '../complete-first-factor.ts'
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

  async execute(input: LoginInput): Promise<TokenPair | MfaChallengeResult> {
    const { users, passwords, audit } = this.deps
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

    const result = await completeFirstFactor(
      this.deps,
      user,
      'password',
      input.deviceName.trim(),
      this.deps.clock.now(),
    )
    if ('mfaRequired' in result) {
      await audit.record({
        actorType: 'person',
        actorId: user.id,
        action: 'auth.login',
        outcome: 'asked',
        metadata: { reason: 'mfa_required' },
        ip: input.ip,
      })
      return result
    }
    await audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.login',
      subjectType: 'session',
      subjectId: result.sessionId,
      outcome: 'success',
      ip: input.ip,
    })
    return result
  }
}
