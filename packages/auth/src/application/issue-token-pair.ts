import type { Session, TokenPair } from '../domain/entities.ts'
import {
  ACCESS_TOKEN_TTL_SECONDS,
  addDays,
  REFRESH_IDLE_TTL_DAYS,
} from '../domain/policies.ts'
import type { AuthDeps } from './ports/auth-deps.port.ts'

/**
 * Emite um par novo para a sessão: grava só o hash do refresh (validade de 30 d, nunca além do teto
 * absoluto da sessão) e assina o access token.
 */
export async function issueTokenPair(
  deps: AuthDeps,
  session: Session,
  now: Date,
  refreshTokenId: string = deps.ids.next(),
): Promise<TokenPair> {
  const refreshToken = deps.secureTokens.generate()
  const idleExpiresAt = addDays(now, REFRESH_IDLE_TTL_DAYS)
  await deps.refreshTokens.create({
    id: refreshTokenId,
    sessionId: session.id,
    tokenHash: deps.digest.digest(refreshToken),
    createdAt: now,
    expiresAt:
      idleExpiresAt.getTime() < session.absoluteExpiresAt.getTime()
        ? idleExpiresAt
        : session.absoluteExpiresAt,
    usedAt: null,
    replacedById: null,
  })
  return {
    accessToken: deps.accessTokens.sign({
      userId: session.userId,
      sessionId: session.id,
    }),
    refreshToken,
    sessionId: session.id,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  }
}
