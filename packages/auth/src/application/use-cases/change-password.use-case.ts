import { AuthError } from '../../domain/errors.ts'
import { validatePassword } from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export interface ChangePasswordInput {
  userId: string
  sessionId: string
  currentPassword: string
  newPassword: string
}

export class ChangePassword {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: ChangePasswordInput): Promise<void> {
    const { users, passwords, sessions } = this.deps
    const user = await users.findById(input.userId)
    if (!user) throw new AuthError('not_found', 'Usuário não encontrado.')
    if (!(await passwords.verify(input.currentPassword, user.passwordHash))) {
      throw new AuthError('invalid_credentials', 'Senha atual incorreta.')
    }
    validatePassword(input.newPassword)

    const now = this.deps.clock.now()
    await users.update(user.id, {
      passwordHash: await passwords.hash(input.newPassword),
      passwordChangedAt: now,
    })
    await sessions.revokeAllForUser(
      user.id,
      'password_change',
      now,
      input.sessionId,
    )
    await this.deps.audit.record({
      actorType: 'person',
      actorId: user.id,
      action: 'auth.password_changed',
      subjectType: 'user',
      subjectId: user.id,
      outcome: 'success',
    })
  }
}
