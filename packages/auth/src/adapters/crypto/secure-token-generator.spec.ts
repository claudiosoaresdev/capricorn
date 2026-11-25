import { describe, expect, it } from 'vitest'

import { NodeSecureTokenGenerator } from './secure-token-generator.ts'

describe('NodeSecureTokenGenerator', () => {
  it('gera 43 caracteres base64url, diferentes a cada chamada', () => {
    const generator = new NodeSecureTokenGenerator()
    const a = generator.generate()
    const b = generator.generate()
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(a).not.toBe(b)
  })
})
