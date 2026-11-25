import type { SecureTokenGenerator } from '../application/ports/secure-token-generator.port.ts'

/** Gera `token-1`, `token-2`, ... (determinístico). */
export class FakeSecureTokenGenerator implements SecureTokenGenerator {
  private counter = 0

  generate(): string {
    this.counter += 1
    return `token-${this.counter}`
  }
}
