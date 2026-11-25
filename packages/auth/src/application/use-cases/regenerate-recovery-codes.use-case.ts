import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'
import { acceptTotpCode, issueRecoveryCodes } from '../two-factor-codes.ts'

export interface RegenerateRecoveryCodesInput {
  userId: string
  code: string
}

export class RegenerateRecoveryCodes {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(
    input: RegenerateRecoveryCodesInput,
  ): Promise<{ recoveryCodes: string[] }> {
    const { users, twoFactors, audit } = this.deps
    const user = await users.findById(input.userId)
    if (!user) throw new AuthError('not_found', 'Usuário não encontrado.')
    const twoFactor = await twoFactors.findByUser(user.id)
    if (!twoFactor?.enabledAt) {
      throw new AuthError(
        'forbidden',
        'A verificação em duas etapas não está ativada.',
      )
    }

    const now = this.deps.clock.now()
    if (!(await acceptTotpCode(this.deps, twoFactor, input.code, now))) {
      await audit.record({
        actorType: 'person',
        actorId: user.id,
        action: 'auth.2fa_failed',
        outcome: 'denied',
        metadata: { step: 'regenerate_recovery_codes', reason: 'invalid_code' },
      })
      throw new AuthError('invalid_code', 'Código inválido.')
    }

    const recoveryCodes = await issueRecoveryCodes(this.deps, user.id)
    await audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.recovery_codes_regenerated',
      subjectType: 'user',
      subjectId: user.id,
      outcome: 'success',
    })
    return { recoveryCodes }
  }
}
