import { describe, expect, it } from 'vitest'

import { SystemClock } from './system-clock.adapter.js'
import { UuidIdGenerator } from './uuid-id-generator.adapter.js'

describe('adapters de sistema', () => {
  it('SystemClock devolve a data atual', () => {
    const before = Date.now()
    const now = new SystemClock().now().getTime()
    expect(now).toBeGreaterThanOrEqual(before)
  })

  it('UuidIdGenerator devolve ids únicos', () => {
    const ids = new UuidIdGenerator()
    expect(ids.next()).not.toBe(ids.next())
  })
})
