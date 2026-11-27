export type KeyName = 'anthropic' | 'refresh-token'

/** Cofre de segredos locais (keychain do SO). Nada aqui sai do computador, exceto o que o uso exigir. */
export interface KeyVaultPort {
  get(name: KeyName): Promise<string | undefined>
  set(name: KeyName, value: string): Promise<void>
}
