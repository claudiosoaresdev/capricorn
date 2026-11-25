import type { TokenDigest } from '../application/ports/token-digest.port.ts'

export class FakeTokenDigest implements TokenDigest {
  digest(token: string): string {
    return `digest:${token}`
  }
}
