export interface TotpVerifier {
  /** Segredo novo em base32. */
  createSecret(): string
  /** URI `otpauth://` para o QR do app autenticador. */
  uri(secret: string, accountName: string): string
  /** Devolve o passo (contador de 30 s) do código aceito, ou `null` se o código não vale em `now`. */
  verify(secret: string, code: string, now: Date): number | null
}
