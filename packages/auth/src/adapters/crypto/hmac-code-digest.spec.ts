import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { HmacCodeDigest } from './hmac-code-digest.ts'

describe('HmacCodeDigest', () => {
  it('é estável e difere do sha256 puro', () => {
    const digest = new HmacCodeDigest('x'.repeat(32))

    expect(digest.digest('123456')).toBe(digest.digest('123456'))
    expect(digest.digest('123456')).not.toBe(
      createHash('sha256').update('123456').digest('hex'),
    )
    expect(digest.digest('123456')).not.toBe(digest.digest('123457'))
  })

  it('pepper diferente gera digest diferente', () => {
    expect(new HmacCodeDigest('x'.repeat(32)).digest('123456')).not.toBe(
      new HmacCodeDigest('y'.repeat(32)).digest('123456'),
    )
  })

  it('pepper com menos de 32 bytes → lança', () => {
    expect(() => new HmacCodeDigest('x'.repeat(31))).toThrow()
  })
})
