import { AuthError } from '../../domain/errors.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class RevokeSession {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: { userId: string; sessionId: string }): Promise<void> {
    const session = await this.deps.sessions.findById(input.sessionId)
    if (!session || session.userId !== input.userId) {
      throw new AuthError('not_found', 'Aparelho não encontrado.')
    }
    if (session.revokedAt !== null) return

    await this.deps.sessions.revoke(
      session.id,
      'device_removed',
      this.deps.clock.now(),
    )
    await this.deps.audit.record({
      actorType: 'person',
      actorId: input.userId,
      action: 'auth.session_revoked',
      subjectType: 'session',
      subjectId: session.id,
      outcome: 'success',
      metadata: { reason: 'device_removed' },
    })
  }
}
