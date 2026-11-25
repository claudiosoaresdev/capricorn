import { describe, expect, it } from 'vitest'

import { resolveEmailLink } from './email-links'

describe('resolveEmailLink', () => {
  it.each([
    ['verify', '?token=abc', '/confirmar-email?token=abc'],
    ['reset', '?token=abc', '/redefinir-senha?token=abc'],
    ['invite', '?token=abc', '/convite?token=abc'],
    ['login', '', '/login'],
    ['forgot-password', '', '/esqueci-a-senha'],
  ])('/l/%s%s → %s', (target, search, expected) => {
    expect(resolveEmailLink(target, search)).toBe(expected)
  })

  it('preserva a query mesmo sem "?"', () => {
    expect(resolveEmailLink('verify', 'token=a&x=1')).toBe(
      '/confirmar-email?token=a&x=1',
    )
  })

  it('alvo desconhecido (ou herdado de Object) devolve null', () => {
    expect(resolveEmailLink('nada', '')).toBeNull()
    expect(resolveEmailLink('toString', '')).toBeNull()
  })
})
