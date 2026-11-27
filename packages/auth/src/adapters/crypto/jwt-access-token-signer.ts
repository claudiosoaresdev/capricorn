import jwt from 'jsonwebtoken'

import type {
  AccessTokenClaims,
  AccessTokenSigner,
} from '../../application/ports/access-token-signer.port.ts'
import { AuthError } from '../../domain/errors.ts'
import {
  ACCESS_TOKEN_TTL_SECONDS,
  JWT_AUDIENCE,
  JWT_ISSUER,
} from '../../domain/policies.ts'

const MIN_SECRET_BYTES = 32
const INVALID_TOKEN_MESSAGE = 'Sessão inválida ou expirada. Entre de novo.'

export class JwtAccessTokenSigner implements AccessTokenSigner {
  private readonly secret: string

  constructor(secret: string) {
    if (Buffer.byteLength(secret, 'utf8') < MIN_SECRET_BYTES) {
      throw new Error(
        `O segredo do JWT precisa ter ao menos ${MIN_SECRET_BYTES} bytes.`,
      )
    }
    this.secret = secret
  }

  sign(claims: AccessTokenClaims): string {
    return jwt.sign({ sid: claims.sessionId }, this.secret, {
      algorithm: 'HS256',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      subject: claims.userId,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    })
  }

  verify(token: string): AccessTokenClaims {
    let payload: string | jwt.JwtPayload
    try {
      payload = jwt.verify(token, this.secret, {
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      })
    } catch {
      throw new AuthError('invalid_token', INVALID_TOKEN_MESSAGE)
    }
    if (
      typeof payload === 'string' ||
      typeof payload.sub !== 'string' ||
      typeof payload.sid !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      throw new AuthError('invalid_token', INVALID_TOKEN_MESSAGE)
    }
    return {
      userId: payload.sub,
      sessionId: payload.sid,
      expiresAt: new Date(payload.exp * 1000),
    }
  }
}
