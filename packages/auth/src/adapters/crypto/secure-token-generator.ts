import { randomBytes } from 'node:crypto'

import type { SecureTokenGenerator } from '../../application/ports/secure-token-generator.port.ts'
import { SECURE_TOKEN_BYTES } from '../../domain/policies.ts'

export class NodeSecureTokenGenerator implements SecureTokenGenerator {
  generate(): string {
    return randomBytes(SECURE_TOKEN_BYTES).toString('base64url')
  }
}
