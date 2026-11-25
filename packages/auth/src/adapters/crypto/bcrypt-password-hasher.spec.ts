import { describe, expect, it } from 'vitest'

import { BcryptPasswordHasher } from './bcrypt-password-hasher.ts'

describe('BcryptPasswordHasher', () => {
  const hasher = new BcryptPasswordHasher()

  it('gera hash bcrypt com custo 12 e verifica', async () => {
    const hash = await hasher.hash('uma senha longa')
    expect(hash.startsWith('$2')).toBe(true)
    expect(hash).toContain('$12$')
    expect(await hasher.verify('uma senha longa', hash)).toBe(true)
    expect(await hasher.verify('outra senha', hash)).toBe(false)
  })
})
