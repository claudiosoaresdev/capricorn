import { describe, expect, it } from 'vitest'

import { Sha256TokenDigest } from './sha256-token-digest.ts'

describe('Sha256TokenDigest', () => {
  it('devolve o sha256 hex', () => {
    expect(new Sha256TokenDigest().digest('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })
})
