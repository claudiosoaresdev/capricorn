import { randomInt } from 'node:crypto'

import type { OneTimeCodeGenerator } from '../../application/ports/one-time-code-generator.port.ts'
import { LOGIN_CODE_LENGTH } from '../../domain/policies.ts'

const UPPER_BOUND = 10 ** LOGIN_CODE_LENGTH

export class NodeOneTimeCodeGenerator implements OneTimeCodeGenerator {
  generate(): string {
    return randomInt(0, UPPER_BOUND).toString().padStart(LOGIN_CODE_LENGTH, '0')
  }
}
