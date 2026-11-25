import type { IdGenerator } from '../application/ports/id-generator.port.ts'

export class SequentialIds implements IdGenerator {
  private counter = 0
  private readonly prefix: string

  constructor(prefix = 'id') {
    this.prefix = prefix
  }

  next(): string {
    this.counter += 1
    return `${this.prefix}-${this.counter}`
  }
}
