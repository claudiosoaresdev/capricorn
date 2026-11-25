import { describe, expect, it } from 'vitest'

import { createPermissionSet, isReadOnly } from './permission-set.js'

describe('createPermissionSet', () => {
  it('normaliza, remove vazios e duplicados', () => {
    const set = createPermissionSet([' Read ', 'Read', '', 'Bash'])
    expect(set.allowedTools).toEqual(['Read', 'Bash'])
  })
})

describe('isReadOnly', () => {
  it('é somente leitura quando só há ferramentas de leitura', () => {
    expect(isReadOnly(createPermissionSet(['Read', 'Grep', 'Glob']))).toBe(true)
  })

  it('é somente leitura quando não há ferramentas', () => {
    expect(isReadOnly(createPermissionSet([]))).toBe(true)
  })

  it('não é somente leitura quando há ferramenta de escrita', () => {
    expect(isReadOnly(createPermissionSet(['Read', 'Bash']))).toBe(false)
  })
})
