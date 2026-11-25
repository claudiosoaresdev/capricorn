import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export interface SetupTwoFactorInput {
  userId: string
  currentPassword: string
}

export interface SetupTwoFactorResult {
  otpauthUri: string
  /** Base32, para digitar à mão no app autenticador. */
  secret: string
}

export class SetupTwoFactor {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: SetupTwoFactorInput): Promise<SetupTwoFactorResult> {
    const { users, passwords, twoFactors, totp, secretCipher, audit } =
      this.deps
    const user = await users.findById(input.userId)
    if (!user) throw new AuthError('not_found', 'Usuário não encontrado.')
    if (!(await passwords.verify(input.currentPassword, user.passwordHash))) {
      await audit.record({
        actorType: 'person',
        actorId: user.id,
        action: 'auth.2fa_failed',
        outcome: 'denied',
        metadata: { step: 'setup', reason: 'invalid_credentials' },
      })
      throw new AuthError('invalid_credentials', 'Senha atual incorreta.')
    }
    // Um setup novo voltaria o registro a pendente: com só a senha, desligaria as duas etapas.
    if ((await twoFactors.findByUser(user.id))?.enabledAt) {
      throw new AuthError(
        'forbidden',
        'A verificação em duas etapas já está ativada.',
      )
    }

    const secret = totp.createSecret()
    await twoFactors.upsertPending(user.id, secretCipher.encrypt(secret))
    return { otpauthUri: totp.uri(secret, user.email), secret }
  }
}
