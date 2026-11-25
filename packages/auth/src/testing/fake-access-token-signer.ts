import type {
  AccessTokenClaims,
  AccessTokenSigner,
} from '../application/ports/access-token-signer.port.ts'
import { AuthError } from '../domain/errors.ts'

/** Formato `access:<userId>:<sessionId>`; não expira. */
export class FakeAccessTokenSigner implements AccessTokenSigner {
  sign(claims: AccessTokenClaims): string {
    return `access:${claims.userId}:${claims.sessionId}`
  }

  verify(token: string): AccessTokenClaims {
    const [prefix, userId, sessionId, ...rest] = token.split(':')
    if (prefix !== 'access' || !userId || !sessionId || rest.length > 0) {
      throw new AuthError('invalid_token')
    }
    return { userId, sessionId }
  }
}
