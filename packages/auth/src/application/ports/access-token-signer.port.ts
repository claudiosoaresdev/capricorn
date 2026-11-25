export interface AccessTokenClaims {
  userId: string
  sessionId: string
}

export interface AccessTokenSigner {
  sign(claims: AccessTokenClaims): string
  /** Lança `AuthError('invalid_token')` se o token for inválido ou expirado. */
  verify(token: string): AccessTokenClaims
}
