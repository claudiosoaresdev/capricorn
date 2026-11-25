import { describe, expect, it } from 'vitest'

import { nodeEnv } from './shared.ts'

describe('nodeEnv', () => {
  it('usa development quando não definido', () => {
    expect(nodeEnv.parse(undefined)).toBe('development')
  })

  it('aceita os ambientes conhecidos', () => {
    expect(nodeEnv.parse('production')).toBe('production')
  })

  it('rejeita valores desconhecidos', () => {
    expect(() => nodeEnv.parse('staging')).toThrow()
  })
})
