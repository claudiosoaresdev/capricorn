import { randomBytes } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { AesGcmSecretCipher } from './aes-gcm-secret-cipher.ts'

const key = randomBytes(32).toString('base64')

describe('AesGcmSecretCipher', () => {
  const cipher = new AesGcmSecretCipher(key)

  it('decrypt(encrypt(s)) === s, com formato iv.tag.cipher em base64url', () => {
    const encrypted = cipher.encrypt('JBSWY3DPEHPK3PXP')

    expect(encrypted).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/)
    expect(encrypted).not.toContain('JBSWY3DPEHPK3PXP')
    expect(cipher.decrypt(encrypted)).toBe('JBSWY3DPEHPK3PXP')
  })

  it('cada cifra usa um iv novo', () => {
    expect(cipher.encrypt('abc')).not.toBe(cipher.encrypt('abc'))
  })

  it('cifra adulterada → lança', () => {
    const [iv, tag, body] = cipher.encrypt('JBSWY3DPEHPK3PXP').split('.')
    const flipped = Buffer.from(body!, 'base64url')
    flipped[0] = flipped[0]! ^ 1
    expect(() =>
      cipher.decrypt(`${iv}.${tag}.${flipped.toString('base64url')}`),
    ).toThrow()
  })

  it('tag truncado → lança', () => {
    const [iv, tag, body] = cipher.encrypt('JBSWY3DPEHPK3PXP').split('.')
    const short = Buffer.from(tag!, 'base64url').subarray(0, 4)
    expect(() =>
      cipher.decrypt(`${iv}.${short.toString('base64url')}.${body}`),
    ).toThrow()
  })

  it('iv com tamanho errado → lança', () => {
    const [, tag, body] = cipher.encrypt('JBSWY3DPEHPK3PXP').split('.')
    const iv = Buffer.alloc(16).toString('base64url')
    expect(() => cipher.decrypt(`${iv}.${tag}.${body}`)).toThrow()
  })

  it('cifra sem as três partes → lança', () => {
    expect(() => cipher.decrypt('abc.def')).toThrow()
  })

  it('chave de outra pessoa não decifra', () => {
    const other = new AesGcmSecretCipher(randomBytes(32).toString('base64'))
    expect(() => other.decrypt(cipher.encrypt('abc'))).toThrow()
  })

  it('chave com tamanho errado → lança', () => {
    expect(
      () => new AesGcmSecretCipher(randomBytes(16).toString('base64')),
    ).toThrow()
  })
})
