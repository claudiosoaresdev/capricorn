import { describe, expect, it } from 'vitest'

import { NodeRecoveryCodeGenerator } from './recovery-code-generator.ts'

describe('NodeRecoveryCodeGenerator', () => {
  it('generate(10): 10 códigos únicos no formato xxxx-xxxx sem l, o, 0 e 1', () => {
    const codes = new NodeRecoveryCodeGenerator().generate(10)

    expect(codes).toHaveLength(10)
    expect(new Set(codes).size).toBe(10)
    for (const code of codes) {
      expect(code).toMatch(/^[a-km-np-z2-9]{4}-[a-km-np-z2-9]{4}$/)
    }
  })
})
