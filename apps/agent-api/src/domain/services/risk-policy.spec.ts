import { describe, expect, it } from 'vitest'

import { createPermissionSet } from '../value-objects/permission-set.js'
import { requiresApproval } from './risk-policy.js'

describe('requiresApproval', () => {
  it('não exige aprovação para leitura', () => {
    expect(requiresApproval(createPermissionSet(['Read']))).toBe(false)
  })

  it('exige aprovação para escrita ou shell', () => {
    expect(requiresApproval(createPermissionSet(['Edit']))).toBe(true)
    expect(requiresApproval(createPermissionSet(['Bash']))).toBe(true)
  })
})
