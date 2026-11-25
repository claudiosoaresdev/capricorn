import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'
import { issueRecoveryCodes } from '../two-factor-codes.ts'

function restartSetup(): AuthError {
  return new AuthError(
    'forbidden',
    'Comece a configuração da verificação em duas etapas de novo.',
  )
}

export interface EnableTwoFactorInput {
  userId: string
  code: string
}

export class EnableTwoFactor {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(
    input: EnableTwoFactorInput,
  ): Promise<{ recoveryCodes: string[] }> {
    const { users, twoFactors, totp, secretCipher, audit } = this.deps
    const user = await users.findById(input.userId)
    if (!user) throw new AuthError('not_found', 'Usuário não encontrado.')
    const twoFactor = await twoFactors.findByUser(user.id)
    if (!twoFactor || twoFactor.enabledAt) throw restartSetup()

    const now = this.deps.clock.now()
    const step = totp.verify(
      secretCipher.decrypt(twoFactor.secretEncrypted),
      input.code.trim(),
      now,
    )
    if (step === null) {
      await audit.record({
        actorType: 'person',
        actorId: user.id,
        action: 'auth.2fa_failed',
        outcome: 'denied',
        metadata: { step: 'enable', reason: 'invalid_code' },
      })
      throw new AuthError('invalid_code', 'Código inválido.')
    }

    // Atômico: no envio duplo só um liga; o outro não gera um segundo jogo de códigos.
    if (!(await twoFactors.enable(user.id, now, step))) throw restartSetup()
    const recoveryCodes = await issueRecoveryCodes(this.deps, user.id)
    await this.deps.email.sendTwoFactorEnabled(user.email, { name: user.name })
    await audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.2fa_enabled',
      subjectType: 'user',
      subjectId: user.id,
      outcome: 'success',
    })
    return { recoveryCodes }
  }
}
