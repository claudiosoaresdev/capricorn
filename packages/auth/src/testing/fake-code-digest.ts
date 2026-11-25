import type { CodeDigest } from '../application/ports/code-digest.port.ts'

export class FakeCodeDigest implements CodeDigest {
  digest(code: string): string {
    return `hmac:${code}`
  }
}
