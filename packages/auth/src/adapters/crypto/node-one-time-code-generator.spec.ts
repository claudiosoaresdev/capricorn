import { describe, expect, it } from 'vitest'

import { NodeOneTimeCodeGenerator } from './node-one-time-code-generator.ts'

describe('NodeOneTimeCodeGenerator', () => {
  it('gera 6 dígitos em 1000 chamadas, com zeros à esquerda', () => {
    const generator = new NodeOneTimeCodeGenerator()
    const codes = Array.from({ length: 1000 }, () => generator.generate())

    for (const code of codes) expect(code).toMatch(/^\d{6}$/)
    expect(codes.some((code) => code.startsWith('0'))).toBe(true)
  })
})
