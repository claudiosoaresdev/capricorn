import { describe, expect, it } from 'vitest'

import { DomainError } from '../errors/domain-error.js'
import { createTaskId } from './task-id.js'

describe('createTaskId', () => {
  it('aceita um id e remove espaços nas pontas', () => {
    expect(createTaskId('  abc  ')).toBe('abc')
  })

  it('rejeita id vazio', () => {
    expect(() => createTaskId('   ')).toThrow(DomainError)
  })
})
