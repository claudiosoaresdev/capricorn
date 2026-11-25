import { createHmac } from 'node:crypto'

import type { CodeDigest } from '../../application/ports/code-digest.port.ts'

const MIN_PEPPER_BYTES = 32

/** HMAC-SHA256 com pepper do servidor: um código de 6 dígitos vazado do banco não se reverte por força bruta. */
export class HmacCodeDigest implements CodeDigest {
  private readonly pepper: string

  constructor(pepper: string) {
    if (Buffer.byteLength(pepper, 'utf8') < MIN_PEPPER_BYTES) {
      throw new Error(
        `O pepper dos códigos precisa ter ao menos ${MIN_PEPPER_BYTES} bytes.`,
      )
    }
    this.pepper = pepper
  }

  digest(code: string): string {
    return createHmac('sha256', this.pepper).update(code).digest('hex')
  }
}
