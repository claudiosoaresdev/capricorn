/** Digest com segredo (HMAC) para códigos curtos, que um SHA-256 puro não protege. */
export interface CodeDigest {
  digest(code: string): string
}
