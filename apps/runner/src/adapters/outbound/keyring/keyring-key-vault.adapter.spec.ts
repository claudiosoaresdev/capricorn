import { describe, expect, it } from 'vitest'

import {
  type KeyringEntry,
  KeyringKeyVault,
} from './keyring-key-vault.adapter.js'

function fakeEntryClass(store: Map<string, string>) {
  return class FakeEntry implements KeyringEntry {
    private readonly id: string
    constructor(service: string, account: string) {
      this.id = `${service}/${account}`
    }
    getPassword(): string | null {
      return store.get(this.id) ?? null
    }
    setPassword(password: string): void {
      store.set(this.id, password)
    }
  }
}

describe('KeyringKeyVault', () => {
  it('returns undefined for missing key', async () => {
    const vault = new KeyringKeyVault(fakeEntryClass(new Map()))
    await expect(vault.get('anthropic')).resolves.toBeUndefined()
  })

  it('stores and reads a key under the capricorn-runner service', async () => {
    const store = new Map<string, string>()
    const vault = new KeyringKeyVault(fakeEntryClass(store))
    await vault.set('refresh-token', 'abc')
    expect(store.get('capricorn-runner/refresh-token')).toBe('abc')
    await expect(vault.get('refresh-token')).resolves.toBe('abc')
    await expect(vault.get('anthropic')).resolves.toBeUndefined()
  })
})
