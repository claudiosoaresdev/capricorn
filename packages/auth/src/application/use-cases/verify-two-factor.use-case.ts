import type { TokenPair } from '../../domain/entities.ts'
import { AuthError } from '../../domain/errors.ts'
import { isExpired, MFA_CHALLENGE_MAX_ATTEMPTS } from '../../domain/policies.ts'
import { startDesktopSession } from '../complete-first-factor.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'
import { acceptTotpCode, digestRecoveryCode } from '../two-factor-codes.ts'

interface VerifyTwoFactorBase {
  challengeToken: string
  deviceName: string
  ip?: string
}

export type VerifyTwoFactorInput =
  | (VerifyTwoFactorBase & { code: string })
  | (VerifyTwoFactorBase & { recoveryCode: string })

type Factor = 'totp' | 'recovery_code'

export class VerifyTwoFactor {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: VerifyTwoFactorInput): Promise<TokenPair> {
    const { mfaChallenges, users, twoFactors, audit } = this.deps
    const now = this.deps.clock.now()
    const factor: Factor = 'recoveryCode' in input ? 'recovery_code' : 'totp'
    const fail = async (
      code: 'invalid_token' | 'invalid_code',
      userId: string | undefined,
    ): Promise<never> => {
      await audit.record({
        actorType: 'person',
        actorId: userId,
        action: 'auth.2fa_failed',
        outcome: 'denied',
        metadata: { step: 'verify', factor, reason: code },
        ip: input.ip,
      })
      throw code === 'invalid_token'
        ? new AuthError('invalid_token', 'Desafio expirado. Entre de novo.')
        : new AuthError('invalid_code', 'Código inválido.')
    }

    // Desafio expirado, já usado ou com tentativas estouradas: o app volta ao começo do login.
    const challenge = await mfaChallenges.findByHash(
      this.deps.digest.digest(input.challengeToken),
    )
    if (!challenge || challenge.usedAt || isExpired(challenge.expiresAt, now)) {
      return fail('invalid_token', challenge?.userId)
    }
    // Conta o palpite antes de comparar (atômico): o 6º em diante nunca passa, nem com o código certo.
    const attempts = await mfaChallenges.incrementAttempts(challenge.id)
    const user = await users.findById(challenge.userId)
    const twoFactor = await twoFactors.findByUser(challenge.userId)
    if (
      attempts > MFA_CHALLENGE_MAX_ATTEMPTS ||
      !user ||
      !twoFactor?.enabledAt
    ) {
      return fail('invalid_token', challenge.userId)
    }

    const accepted =
      'recoveryCode' in input
        ? await this.spendRecoveryCode(user.id, input.recoveryCode, now)
        : await acceptTotpCode(this.deps, twoFactor, input.code, now)
    if (!accepted) return fail('invalid_code', user.id)
    // Atômico: duas requisições com o mesmo desafio não abrem duas sessões.
    if (!(await mfaChallenges.markUsed(challenge.id, now))) {
      return fail('invalid_token', user.id)
    }

    const pair = await startDesktopSession(
      this.deps,
      user.id,
      input.deviceName.trim(),
      now,
    )
    if (factor === 'recovery_code') {
      const remaining = await this.deps.recoveryCodes.countUnused(user.id)
      await this.deps.email.sendRecoveryCodeUsed(user.email, {
        name: user.name,
        remaining,
      })
      await audit.record({
        actorType: 'person',
        actorId: user.id,
        action: 'auth.recovery_code_used',
        subjectType: 'user',
        subjectId: user.id,
        outcome: 'success',
        metadata: { remaining },
        ip: input.ip,
      })
    }
    await audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.login',
      subjectType: 'session',
      subjectId: pair.sessionId,
      outcome: 'success',
      metadata: { method: 'mfa', firstFactor: challenge.method, factor },
      ip: input.ip,
    })
    return pair
  }

  /** Gasta o código de recuperação (atômico): `false` se não existe ou já foi usado. */
  private async spendRecoveryCode(
    userId: string,
    code: string,
    now: Date,
  ): Promise<boolean> {
    const { recoveryCodes } = this.deps
    const stored = await recoveryCodes.findUnused(
      userId,
      digestRecoveryCode(this.deps, code),
    )
    return stored !== null && recoveryCodes.markUsed(stored.id, now)
  }
}
