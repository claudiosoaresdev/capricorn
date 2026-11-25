import { Secret, TOTP } from 'otpauth'

import type { TotpVerifier } from '../../application/ports/totp-verifier.port.ts'
import { TOTP_ISSUER } from '../../domain/policies.ts'

const SECRET_BYTES = 20
const WINDOW_STEPS = 1

function totpFor(secret: string, accountName = ''): TOTP {
  return new TOTP({
    issuer: TOTP_ISSUER,
    label: accountName,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secret),
  })
}

export class OtpauthTotpVerifier implements TotpVerifier {
  createSecret(): string {
    return new Secret({ size: SECRET_BYTES }).base32
  }

  uri(secret: string, accountName: string): string {
    return totpFor(secret, accountName).toString()
  }

  verify(secret: string, code: string, now: Date): number | null {
    const totp = totpFor(secret)
    const timestamp = now.getTime()
    const delta = totp.validate({
      token: code,
      timestamp,
      window: WINDOW_STEPS,
    })
    if (delta === null) return null
    return totp.counter({ timestamp }) + delta
  }
}
