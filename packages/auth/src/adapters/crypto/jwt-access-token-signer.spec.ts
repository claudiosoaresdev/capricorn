import jwt from 'jsonwebtoken'
import { describe, expect, it } from 'vitest'

import { AuthError } from '../../domain/errors.ts'
import { JwtAccessTokenSigner } from './jwt-access-token-signer.ts'

const SECRET = 'x'.repeat(32)
const signer = new JwtAccessTokenSigner(SECRET)
const base = { iss: 'capricorn-api', aud: 'capricorn-clients' }

function invalid(token: string): void {
  try {
    signer.verify(token)
  } catch (error) {
    expect(error).toBeInstanceOf(AuthError)
    expect((error as AuthError).code).toBe('invalid_token')
    expect((error as AuthError).message).toBe(
      'Sessão inválida ou expirada. Entre de novo.',
    )
    return
  }
  throw new Error('deveria ter lançado')
}

describe('JwtAccessTokenSigner', () => {
  it('assina e verifica', () => {
    const token = signer.sign({ userId: 'u', sessionId: 's' })
    const payload = jwt.decode(token) as jwt.JwtPayload
    expect(signer.verify(token)).toEqual({
      userId: 'u',
      sessionId: 's',
      expiresAt: new Date(payload.exp! * 1000),
    })
    expect(payload.exp! - payload.iat!).toBe(900)
  })

  it('recusa token expirado', () => {
    const past = Math.floor(Date.now() / 1000) - 10
    invalid(jwt.sign({ ...base, sub: 'u', sid: 's', exp: past }, SECRET))
  })

  it('recusa outro segredo', () => {
    invalid(jwt.sign({ ...base, sub: 'u', sid: 's' }, 'y'.repeat(32)))
  })

  it('recusa alg none e HS512', () => {
    const none = jwt.sign({ ...base, sub: 'u', sid: 's' }, '', {
      algorithm: 'none',
    })
    invalid(none)
    invalid(
      jwt.sign({ ...base, sub: 'u', sid: 's' }, SECRET, { algorithm: 'HS512' }),
    )
  })

  it('recusa audience e issuer diferentes', () => {
    invalid(
      jwt.sign(
        { iss: 'capricorn-api', aud: 'outro', sub: 'u', sid: 's' },
        SECRET,
      ),
    )
    invalid(
      jwt.sign(
        { iss: 'outro', aud: 'capricorn-clients', sub: 'u', sid: 's' },
        SECRET,
      ),
    )
  })

  it('recusa token sem exp', () => {
    invalid(jwt.sign({ ...base, sub: 'u', sid: 's' }, SECRET))
  })

  it('recusa token sem sub ou sid', () => {
    invalid(jwt.sign({ ...base, sid: 's' }, SECRET))
    invalid(jwt.sign({ ...base, sub: 'u' }, SECRET))
  })

  it('recusa lixo', () => {
    invalid('nao-e-jwt')
  })

  it('recusa token com payload em texto puro', () => {
    invalid(jwt.sign('texto puro', SECRET, { algorithm: 'HS256' }))
  })

  it('recusa segredo curto', () => {
    expect(() => new JwtAccessTokenSigner('curto')).toThrow()
  })
})
