import type { TotpVerifier } from '../application/ports/totp-verifier.port.ts'
import { TOTP_ISSUER } from '../domain/policies.ts'

/** Valores fixos de teste: `'123456'` vale no passo 1 e `'654321'` no passo 2, em qualquer instante. */
const ACCEPTED_STEPS: Record<string, number> = { '123456': 1, '654321': 2 }

export class FakeTotpVerifier implements TotpVerifier {
  createSecret(): string {
    return 'JBSWY3DPEHPK3PXP'
  }

  uri(secret: string, accountName: string): string {
    return `otpauth://totp/${TOTP_ISSUER}:${encodeURIComponent(accountName)}?secret=${secret}&issuer=${TOTP_ISSUER}`
  }

  verify(_secret: string, code: string, _now: Date): number | null {
    return ACCEPTED_STEPS[code] ?? null
  }
}
