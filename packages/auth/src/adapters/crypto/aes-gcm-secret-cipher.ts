import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

import type { SecretCipher } from '../../application/ports/secret-cipher.port.ts'

const ALGORITHM = 'aes-256-gcm'
const KEY_BYTES = 32
const IV_BYTES = 12
const TAG_BYTES = 16

/** AES-256-GCM; a cifra sai como `iv.tag.cipher`, cada parte em base64url. */
export class AesGcmSecretCipher implements SecretCipher {
  private readonly key: Buffer

  constructor(key: string) {
    const bytes = Buffer.from(key, 'base64')
    if (bytes.length !== KEY_BYTES) {
      throw new Error(
        `A chave de cifra precisa ter ${KEY_BYTES} bytes em base64.`,
      )
    }
    this.key = bytes
  }

  encrypt(plain: string): string {
    const iv = randomBytes(IV_BYTES)
    const cipher = createCipheriv(ALGORITHM, this.key, iv)
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
    return [iv, cipher.getAuthTag(), body]
      .map((part) => part.toString('base64url'))
      .join('.')
  }

  decrypt(encrypted: string): string {
    const parts = encrypted.split('.')
    if (parts.length !== 3) throw new Error('Cifra em formato inválido.')
    const [iv, tag, body] = parts.map((part) => Buffer.from(part, 'base64url'))
    if (iv!.length !== IV_BYTES || tag!.length !== TAG_BYTES) {
      throw new Error('Cifra em formato inválido.')
    }
    const decipher = createDecipheriv(ALGORITHM, this.key, iv!, {
      authTagLength: TAG_BYTES,
    })
    decipher.setAuthTag(tag!)
    return Buffer.concat([decipher.update(body!), decipher.final()]).toString(
      'utf8',
    )
  }
}
