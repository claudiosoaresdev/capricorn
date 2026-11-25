import { randomInt } from 'node:crypto'

import type { RecoveryCodeGenerator } from '../../application/ports/recovery-code-generator.port.ts'

/** a–z sem `l` e `o`, e 2–9: nada que se confunda ao ler ou digitar. */
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789'
const GROUP_LENGTH = 4

function group(): string {
  let out = ''
  for (let i = 0; i < GROUP_LENGTH; i += 1) {
    out += ALPHABET[randomInt(0, ALPHABET.length)]
  }
  return out
}

export class NodeRecoveryCodeGenerator implements RecoveryCodeGenerator {
  generate(count: number): string[] {
    const codes = new Set<string>()
    while (codes.size < count) codes.add(`${group()}-${group()}`)
    return [...codes]
  }
}
