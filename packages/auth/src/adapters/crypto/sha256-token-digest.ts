import { createHash } from 'node:crypto'

import type { TokenDigest } from '../../application/ports/token-digest.port.ts'

export class Sha256TokenDigest implements TokenDigest {
  digest(token: string): string {
    return createHash('sha256').update(token).digest('hex')
  }
}
