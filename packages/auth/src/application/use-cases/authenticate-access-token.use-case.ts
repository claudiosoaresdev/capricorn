import { AuthError } from '../../domain/errors.ts'
import { isExpired } from '../../domain/policies.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export class AuthenticateAccessToken {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: {
    accessToken: string
  }): Promise<{ userId: string; sessionId: string; expiresAt?: Date }> {
    const claims = this.deps.accessTokens.verify(input.accessToken)
    const session = await this.deps.sessions.findById(claims.sessionId)
    if (!session || session.userId !== claims.userId) {
      throw new AuthError('invalid_token', 'Sessão inválida.')
    }
    if (session.revokedAt !== null) {
      throw new AuthError('session_revoked', 'Sessão encerrada. Entre de novo.')
    }
    if (isExpired(session.absoluteExpiresAt, this.deps.clock.now())) {
      throw new AuthError('session_expired', 'Sessão expirada. Entre de novo.')
    }
    return {
      userId: session.userId,
      sessionId: session.id,
      ...(claims.expiresAt && { expiresAt: claims.expiresAt }),
    }
  }
}
