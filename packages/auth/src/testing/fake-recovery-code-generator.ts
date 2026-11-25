import type { RecoveryCodeGenerator } from '../application/ports/recovery-code-generator.port.ts'

/** Gera `rc01-aaaa`, `rc02-aaaa`, ... sem repetir entre chamadas (determinístico). */
export class FakeRecoveryCodeGenerator implements RecoveryCodeGenerator {
  private counter = 0

  generate(count: number): string[] {
    return Array.from({ length: count }, () => {
      this.counter += 1
      return `rc${String(this.counter).padStart(2, '0')}-aaaa`
    })
  }
}
