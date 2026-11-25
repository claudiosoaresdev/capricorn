import type { Session, TokenPair } from '../../domain/entities.ts'
import { AuthError } from '../../domain/errors.ts'
import { isExpired, REFRESH_GRACE_SECONDS } from '../../domain/policies.ts'
import { issueTokenPair } from '../issue-token-pair.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

const GRACE_MS = REFRESH_GRACE_SECONDS * 1_000

export class RefreshSession {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: { refreshToken: string }): Promise<TokenPair> {
    const { refreshTokens, sessions, digest } = this.deps
    const now = this.deps.clock.now()

    const token = await refreshTokens.findByHash(
      digest.digest(input.refreshToken),
    )
    if (!token) throw new AuthError('invalid_token', 'Sessão inválida.')
    const session = await sessions.findById(token.sessionId)
    if (!session) throw new AuthError('invalid_token', 'Sessão inválida.')
    if (session.revokedAt !== null) {
      throw new AuthError('session_revoked', 'Sessão encerrada. Entre de novo.')
    }
    if (isExpired(session.absoluteExpiresAt, now)) {
      throw new AuthError('session_expired', 'Sessão expirada. Entre de novo.')
    }

    // Sem uso anterior: tenta rotacionar. Quem perde a corrida no markUsed é tratado
    // como reuso de agora mesmo, ou seja, dentro da janela de graça.
    const usedAt = token.usedAt ?? now
    if (token.usedAt === null) {
      if (isExpired(token.expiresAt, now)) {
        throw new AuthError(
          'session_expired',
          'Sessão expirada. Entre de novo.',
        )
      }
      const replacementId = this.deps.ids.next()
      if (await refreshTokens.markUsed(token.id, now, replacementId)) {
        return this.issue(session, now, replacementId)
      }
    }

    if (now.getTime() - usedAt.getTime() <= GRACE_MS) {
      return this.issue(session, now)
    }

    await sessions.revoke(session.id, 'refresh_reuse', now)
    await this.deps.audit.record({
      actorType: 'system',
      action: 'auth.refresh_reuse',
      subjectType: 'session',
      subjectId: session.id,
      outcome: 'denied',
      metadata: { userId: session.userId },
    })
    throw new AuthError(
      'refresh_reuse',
      'Sessão encerrada por segurança. Entre de novo.',
    )
  }

  private async issue(
    session: Session,
    now: Date,
    refreshTokenId?: string,
  ): Promise<TokenPair> {
    const pair = await issueTokenPair(this.deps, session, now, refreshTokenId)
    await this.deps.sessions.touch(session.id, now)
    return pair
  }
}
