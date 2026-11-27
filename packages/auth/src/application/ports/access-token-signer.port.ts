export interface AccessTokenClaims {
  userId: string
  sessionId: string
  /** Quando o token vence (`verify`); ausente se o assinador não expira tokens. */
  expiresAt?: Date
}

export interface AccessTokenSigner {
  sign(claims: AccessTokenClaims): string
  /** Lança `AuthError('invalid_token')` se o token for inválido ou expirado. */
  verify(token: string): AccessTokenClaims
}
