/** Par de tokens da API (`/auth/login`, `/auth/refresh`, `/auth/2fa/verify`…). */
export type TokenPair = {
  accessToken: string
  refreshToken: string
  sessionId: string
  /** Segundos até o access token vencer (15 min). */
  expiresIn: number
}

export function isTokenPair(value: unknown): value is TokenPair {
  if (typeof value !== 'object' || value === null) return false
  const pair = value as Record<string, unknown>
  return (
    typeof pair.accessToken === 'string' &&
    typeof pair.refreshToken === 'string' &&
    typeof pair.sessionId === 'string' &&
    typeof pair.expiresIn === 'number'
  )
}

/**
 * Tokens guardados no JWT do next-auth (cookie criptografado, httpOnly). O
 * refresh token nunca sai do servidor: a sessão do navegador só leva o
 * access token e o vencimento.
 */
export type SessionTokens = {
  accessToken: string
  refreshToken: string
  sessionId: string
  /** Vencimento do access token (epoch em ms). */
  expiresAt: number
}

export function sessionTokensFrom(
  pair: TokenPair,
  now = Date.now(),
): SessionTokens {
  return {
    accessToken: pair.accessToken,
    refreshToken: pair.refreshToken,
    sessionId: pair.sessionId,
    expiresAt: now + pair.expiresIn * 1000,
  }
}
