import type { SecretCipher } from '../application/ports/secret-cipher.port.ts'

const PREFIX = 'plain:'

/** "Cifra" legível para testes: `plain:<texto>`. */
export class PlainSecretCipher implements SecretCipher {
  encrypt(plain: string): string {
    return `${PREFIX}${plain}`
  }

  decrypt(cipher: string): string {
    if (!cipher.startsWith(PREFIX)) throw new Error('Cifra inválida.')
    return cipher.slice(PREFIX.length)
  }
}
