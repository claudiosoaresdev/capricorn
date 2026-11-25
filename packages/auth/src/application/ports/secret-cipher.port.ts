/** Cifra reversível para segredos guardados no banco (ex.: segredo TOTP). */
export interface SecretCipher {
  encrypt(plain: string): string
  decrypt(cipher: string): string
}
