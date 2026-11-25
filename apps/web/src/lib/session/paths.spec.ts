import { describe, expect, it } from 'vitest'

import {
  homePath,
  isPublicPath,
  loginPath,
  safeNextPath,
  splitLocale,
  withNext,
} from './paths'

describe('splitLocale', () => {
  it('separa o prefixo de idioma', () => {
    expect(splitLocale('/en/sign-in')).toEqual({
      locale: 'en',
      path: '/sign-in',
    })
    expect(splitLocale('/es')).toEqual({ locale: 'es', path: '/' })
    expect(splitLocale('/sign-in')).toEqual({
      locale: undefined,
      path: '/sign-in',
    })
    expect(splitLocale('/')).toEqual({ locale: undefined, path: '/' })
    expect(splitLocale('/english')).toEqual({
      locale: undefined,
      path: '/english',
    })
  })
})

describe('isPublicPath', () => {
  it('telas de entrada são públicas (com subcaminhos)', () => {
    for (const path of [
      '/sign-in',
      '/sign-in/two-factor',
      '/sign-in/code',
      '/sign-up',
      '/forgot-password',
      '/reset-password',
      '/confirm-email',
      '/invites',
    ]) {
      expect(isPublicPath(path)).toBe(true)
    }
  })

  it('o resto é protegido', () => {
    expect(isPublicPath('/')).toBe(false)
    expect(isPublicPath('/settings')).toBe(false)
    expect(isPublicPath('/loginx')).toBe(false)
  })
})

describe('safeNextPath', () => {
  it('aceita caminho interno com query', () => {
    expect(safeNextPath('/settings?aba=1')).toBe('/settings?aba=1')
  })

  it('recusa externos, protocolo relativo e barra invertida', () => {
    for (const value of [
      'https://evil.test',
      '//evil.test',
      '/\\evil.test',
      'javascript:alert(1)',
      'login',
      '',
      null,
      undefined,
    ]) {
      expect(safeNextPath(value)).toBeNull()
    }
  })

  it('não volta para as telas de entrada (com ou sem idioma)', () => {
    expect(safeNextPath('/sign-in')).toBeNull()
    expect(safeNextPath('/sign-in/two-factor')).toBeNull()
    expect(safeNextPath('/en/sign-in')).toBeNull()
    expect(safeNextPath('/es/sign-up?x=1')).toBeNull()
  })

  it('exceção: /invites (aceitar depois de entrar), sem query nem hash — o token do convite nunca volta para a URL', () => {
    expect(safeNextPath('/invites')).toBe('/invites')
    expect(safeNextPath('/invites?token=abc#x')).toBe('/invites')
    expect(safeNextPath('/en/invites?token=abc')).toBe('/en/invites')
    expect(safeNextPath('/invites/outra')).toBeNull()
    expect(safeNextPath('/invites//evil.com')).toBeNull()
    expect(safeNextPath('/invites/..//evil.com')).toBeNull()
    expect(safeNextPath('/.//invites')).toBeNull()
  })

  it.each([
    '/\t/evil.com',
    '/\n/evil.com',
    '/\r//evil.com',
    '//evil.com',
    '/\\evil.com',
    'https://evil.com',
    '/\u0000/evil.com',
    '/\u007f/evil.com',
    '/.//evil.com',
    '/a/..//evil.com',
    '/..//evil.com',
    '/./\\evil.com',
  ])('recusa %j (controle, outra origem)', (value) => {
    expect(safeNextPath(value)).toBeNull()
  })

  it('devolve o caminho normalizado (não a entrada crua)', () => {
    expect(safeNextPath('/a/../settings?x=1#y')).toBe('/settings?x=1#y')
    expect(safeNextPath('/en/settings')).toBe('/en/settings')
  })
})

describe('loginPath', () => {
  it('pt-BR sem prefixo; outros com prefixo', () => {
    expect(loginPath(undefined)).toBe('/sign-in')
    expect(loginPath('en')).toBe('/en/sign-in')
  })

  it('leva next e motivo na query', () => {
    expect(loginPath('es', { next: '/x?y=1', reason: 'session_expired' })).toBe(
      '/es/sign-in?next=%2Fx%3Fy%3D1&reason=session_expired',
    )
  })

  it('next "/" é omitido', () => {
    expect(loginPath(undefined, { next: '/' })).toBe('/sign-in')
  })
})

describe('homePath', () => {
  it('pt-BR é a raiz; outros com prefixo', () => {
    expect(homePath('pt-BR')).toBe('/')
    expect(homePath(undefined)).toBe('/')
    expect(homePath('es')).toBe('/es')
  })
})

describe('withNext', () => {
  it('leva o next na query; sem next, só o caminho', () => {
    expect(withNext('/sign-in/code', '/x?y=1')).toBe(
      '/sign-in/code?next=%2Fx%3Fy%3D1',
    )
    expect(withNext('/sign-in', null)).toBe('/sign-in')
  })
})
