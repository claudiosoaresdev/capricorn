import { describe, expect, it } from 'vitest'

import { resolveEmailLink } from './email-links'

describe('resolveEmailLink', () => {
  it.each([
    ['verify', '?token=abc', '/confirm-email?token=abc'],
    ['reset', '?token=abc', '/reset-password?token=abc'],
    ['invite', '?token=abc', '/invites?token=abc'],
    ['login', '', '/sign-in'],
    ['forgot-password', '', '/forgot-password'],
  ])('/l/%s%s → %s', (target, search, expected) => {
    expect(resolveEmailLink(target, search)).toBe(expected)
  })

  it('preserva a query mesmo sem "?"', () => {
    expect(resolveEmailLink('verify', 'token=a&x=1')).toBe(
      '/confirm-email?token=a&x=1',
    )
  })

  it('alvo desconhecido (ou herdado de Object) devolve null', () => {
    expect(resolveEmailLink('nada', '')).toBeNull()
    expect(resolveEmailLink('toString', '')).toBeNull()
  })
})
