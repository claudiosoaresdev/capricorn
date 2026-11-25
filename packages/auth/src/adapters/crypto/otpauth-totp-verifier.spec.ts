import { Secret, TOTP } from 'otpauth'
import { describe, expect, it } from 'vitest'

import { OtpauthTotpVerifier } from './otpauth-totp-verifier.ts'

const t = new Date('2026-01-01T00:00:10.000Z')
const stepAt = (date: Date) => Math.floor(date.getTime() / 30_000)
const at = (offsetSeconds: number) =>
  new Date(t.getTime() + offsetSeconds * 1000)

function codeAt(secret: string, date: Date): string {
  return TOTP.generate({
    secret: Secret.fromBase32(secret),
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    timestamp: date.getTime(),
  })
}

describe('OtpauthTotpVerifier', () => {
  const verifier = new OtpauthTotpVerifier()

  it('createSecret gera base32 de 160 bits, diferente a cada chamada', () => {
    const secret = verifier.createSecret()
    expect(secret).toMatch(/^[A-Z2-7]{32}$/)
    expect(verifier.createSecret()).not.toBe(secret)
  })

  it('uri usa issuer Capricorn, SHA1, 6 dígitos e 30 s', () => {
    const secret = verifier.createSecret()
    const uri = verifier.uri(secret, 'ana@x.com')

    expect(uri).toMatch(/^otpauth:\/\/totp\/Capricorn:ana%40x\.com\?/)
    const params = new URL(uri).searchParams
    expect(params.get('issuer')).toBe('Capricorn')
    expect(params.get('secret')).toBe(secret)
    expect(params.get('algorithm')).toBe('SHA1')
    expect(params.get('digits')).toBe('6')
    expect(params.get('period')).toBe('30')
  })

  it('código de t passa em t, t-30 s e t+30 s e devolve o passo do código', () => {
    const secret = verifier.createSecret()
    const code = codeAt(secret, t)

    expect(verifier.verify(secret, code, t)).toBe(stepAt(t))
    expect(verifier.verify(secret, code, at(-30))).toBe(stepAt(t))
    expect(verifier.verify(secret, code, at(30))).toBe(stepAt(t))
  })

  it('código de t falha em t+90 s', () => {
    const secret = verifier.createSecret()
    expect(verifier.verify(secret, codeAt(secret, t), at(90))).toBeNull()
  })

  it('código errado → null', () => {
    const secret = verifier.createSecret()
    const code = codeAt(secret, t)
    const wrong = code === '000000' ? '000001' : '000000'
    expect(verifier.verify(secret, wrong, t)).toBeNull()
  })
})
