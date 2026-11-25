import { randomUUID } from 'node:crypto'

import type { IdGeneratorPort } from '../../../application/ports/outbound/id-generator.port.js'

export class UuidIdGenerator implements IdGeneratorPort {
  next(): string {
    return randomUUID()
  }
}
