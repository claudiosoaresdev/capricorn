import { Entry } from '@napi-rs/keyring'

import type {
  KeyName,
  KeyVaultPort,
} from '../../../application/ports/outbound/key-vault.port.js'

const SERVICE = 'capricorn-runner'

/** Parte do `Entry` do `@napi-rs/keyring` que usamos (injetável nos testes). */
export interface KeyringEntry {
  getPassword(): string | null
  setPassword(password: string): void
}
export type KeyringEntryClass = new (
  service: string,
  account: string,
) => KeyringEntry

/** Guarda as chaves no keychain do SO, sob o serviço `capricorn-runner`. */
export class KeyringKeyVault implements KeyVaultPort {
  constructor(private readonly entryClass: KeyringEntryClass = Entry) {}

  get(name: KeyName): Promise<string | undefined> {
    return Promise.resolve(this.entry(name).getPassword() ?? undefined)
  }

  set(name: KeyName, value: string): Promise<void> {
    this.entry(name).setPassword(value)
    return Promise.resolve()
  }

  private entry(name: KeyName): KeyringEntry {
    return new this.entryClass(SERVICE, name)
  }
}
