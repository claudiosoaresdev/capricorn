import type { MfaChallengeResult, TokenPair } from '../../domain/entities.ts'
import { AuthError } from '../../domain/errors.ts'
import {
  LOGIN_CODE_MAX_ATTEMPTS,
  normalizeEmail,
} from '../../domain/policies.ts'
import { completeFirstFactor } from '../complete-first-factor.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export interface VerifyLoginCodeInput {
  email: string
  code: string
  deviceName: string
  ip?: string
}

export class VerifyLoginCode {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(
    input: VerifyLoginCodeInput,
  ): Promise<TokenPair | MfaChallengeResult> {
    const { users, loginCodes, codeDigest, audit } = this.deps
    const now = this.deps.clock.now()
    const user = await users.findByEmail(normalizeEmail(input.email))
    const stored = user
      ? await loginCodes.findActiveForUser(user.id, now)
      : null

    // Conta o palpite antes de comparar (atômico): o 6º em diante nunca passa, nem com o código certo.
    const attempts = stored ? await loginCodes.incrementAttempts(stored.id) : 0
    const verified =
      user &&
      stored &&
      attempts <= LOGIN_CODE_MAX_ATTEMPTS &&
      stored.codeHash === codeDigest.digest(input.code.trim()) &&
      (await loginCodes.markUsed(stored.id, now))
        ? user
        : null
    if (!verified) {
      await audit.record({
        actorType: 'person',
        actorId: user?.id,
        action: 'auth.login',
        outcome: 'denied',
        metadata: { method: 'email_code', reason: 'invalid_code' },
        ip: input.ip,
      })
      throw new AuthError('invalid_code', 'Código inválido ou expirado.')
    }

    if (!verified.emailVerifiedAt) {
      await users.update(verified.id, { emailVerifiedAt: now })
    }
    const result = await completeFirstFactor(
      this.deps,
      verified,
      'email_code',
      input.deviceName.trim(),
      now,
    )
    if ('mfaRequired' in result) {
      await audit.record({
        actorType: 'person',
        actorId: verified.id,
        action: 'auth.login',
        outcome: 'asked',
        metadata: { method: 'email_code', reason: 'mfa_required' },
        ip: input.ip,
      })
      return result
    }
    await audit.record({
      actorType: 'person',
      actorId: verified.id,
      action: 'auth.login',
      subjectType: 'session',
      subjectId: result.sessionId,
      outcome: 'success',
      metadata: { method: 'email_code' },
      ip: input.ip,
    })
    return result
  }
}
