import { describe, expect, it } from 'vitest'

import { AuthError } from './errors.ts'
import {
  addDays,
  addHours,
  addMinutes,
  addSeconds,
  isExpired,
  normalizeEmail,
  validatePassword,
} from './policies.ts'

function codeOf(fn: () => void): string | undefined {
  try {
    fn()
  } catch (error) {
    return (error as AuthError).code
  }
  return undefined
}

describe('normalizeEmail', () => {
  it('apara e põe em minúsculas', () => {
    expect(normalizeEmail(' Ana@Exemplo.COM ')).toBe('ana@exemplo.com')
  })
})

describe('validatePassword', () => {
  it('recusa senha curta', () => {
    expect(codeOf(() => validatePassword('curta'))).toBe('weak_password')
  })

  it('conta caracteres (code points): 12 emoji passam', () => {
    expect(() => validatePassword('😀'.repeat(12))).not.toThrow()
  })

  it('11 emoji são curtos demais', () => {
    expect(codeOf(() => validatePassword('😀'.repeat(11)))).toBe(
      'weak_password',
    )
  })

  it('conta bytes no máximo: 40 "ç" (80 bytes) são longas demais', () => {
    expect(codeOf(() => validatePassword('ç'.repeat(40)))).toBe(
      'password_too_long',
    )
  })

  it('aceita 72 bytes e recusa 73', () => {
    expect(() => validatePassword('a'.repeat(72))).not.toThrow()
    expect(codeOf(() => validatePassword('a'.repeat(73)))).toBe(
      'password_too_long',
    )
  })
})

describe('AuthError', () => {
  it('usa o código como mensagem por padrão', () => {
    const error = new AuthError('forbidden')
    expect(error.message).toBe('forbidden')
    expect(error.name).toBe('AuthError')
    expect(error).toBeInstanceOf(Error)
  })
})

describe('datas', () => {
  const t = new Date('2026-01-01T00:00:00.000Z')

  it('soma segundos, minutos, horas e dias', () => {
    expect(addSeconds(t, 120).toISOString()).toBe('2026-01-01T00:02:00.000Z')
    expect(addMinutes(t, 10).toISOString()).toBe('2026-01-01T00:10:00.000Z')
    expect(addHours(t, 24).toISOString()).toBe('2026-01-02T00:00:00.000Z')
    expect(addDays(t, 7).toISOString()).toBe('2026-01-08T00:00:00.000Z')
  })

  it('isExpired: no instante exato já expirou', () => {
    expect(isExpired(t, t)).toBe(true)
    expect(isExpired(t, new Date(t.getTime() - 1))).toBe(false)
    expect(isExpired(t, new Date(t.getTime() + 1))).toBe(true)
  })
})
