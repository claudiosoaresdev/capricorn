import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'
import { acceptTotpCode } from '../two-factor-codes.ts'

export interface DisableTwoFactorInput {
  userId: string
  currentPassword: string
  code: string
}

export class DisableTwoFactor {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  /** Desliga as duas etapas e apaga segredo e códigos de recuperação. As sessões continuam. */
  async execute(input: DisableTwoFactorInput): Promise<void> {
    const { users, passwords, twoFactors, recoveryCodes, audit } = this.deps
    const user = await users.findById(input.userId)
    if (!user) throw new AuthError('not_found', 'Usuário não encontrado.')
    if (!(await passwords.verify(input.currentPassword, user.passwordHash))) {
      await audit.record({
        actorType: 'person',
        actorId: user.id,
        action: 'auth.2fa_failed',
        outcome: 'denied',
        metadata: { step: 'disable', reason: 'invalid_credentials' },
      })
      throw new AuthError('invalid_credentials', 'Senha atual incorreta.')
    }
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
        metadata: { step: 'disable', reason: 'invalid_code' },
      })
      throw new AuthError('invalid_code', 'Código inválido.')
    }

    await twoFactors.remove(user.id)
    await recoveryCodes.replaceAll(user.id, [])
    await this.deps.email.sendTwoFactorDisabled(user.email, { name: user.name })
    await audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.2fa_disabled',
      subjectType: 'user',
      subjectId: user.id,
      outcome: 'success',
    })
  }
}
