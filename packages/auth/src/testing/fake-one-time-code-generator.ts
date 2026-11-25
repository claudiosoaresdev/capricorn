import type { OneTimeCodeGenerator } from '../application/ports/one-time-code-generator.port.ts'
import { LOGIN_CODE_LENGTH } from '../domain/policies.ts'

/** Gera `000001`, `000002`, ... (determinístico). */
export class FakeOneTimeCodeGenerator implements OneTimeCodeGenerator {
  private counter = 0

  generate(): string {
    this.counter += 1
    return String(this.counter).padStart(LOGIN_CODE_LENGTH, '0')
  }
}
