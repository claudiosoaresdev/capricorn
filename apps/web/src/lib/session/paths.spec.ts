import { describe, expect, it } from 'vitest'

import {
  homePath,
  isPublicPath,
  loginPath,
  safeNextPath,
  splitLocale,
} from './paths'

describe('splitLocale', () => {
  it('separa o prefixo de idioma', () => {
    expect(splitLocale('/en/login')).toEqual({ locale: 'en', path: '/login' })
    expect(splitLocale('/es')).toEqual({ locale: 'es', path: '/' })
    expect(splitLocale('/login')).toEqual({ locale: undefined, path: '/login' })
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
      '/login',
      '/login/duas-etapas',
      '/login/codigo',
      '/cadastro',
      '/esqueci-a-senha',
      '/redefinir-senha',
      '/confirmar-email',
      '/convite',
    ]) {
      expect(isPublicPath(path)).toBe(true)
    }
  })

  it('o resto é protegido', () => {
    expect(isPublicPath('/')).toBe(false)
    expect(isPublicPath('/configuracoes')).toBe(false)
    expect(isPublicPath('/loginx')).toBe(false)
  })
})

describe('safeNextPath', () => {
  it('aceita caminho interno com query', () => {
    expect(safeNextPath('/configuracoes?aba=1')).toBe('/configuracoes?aba=1')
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

  it('não volta para as telas de entrada', () => {
    expect(safeNextPath('/login')).toBeNull()
    expect(safeNextPath('/login/duas-etapas')).toBeNull()
  })
})

describe('loginPath', () => {
  it('pt-BR sem prefixo; outros com prefixo', () => {
    expect(loginPath(undefined)).toBe('/login')
    expect(loginPath('en')).toBe('/en/login')
  })

  it('leva next e motivo na query', () => {
    expect(loginPath('es', { next: '/x?y=1', reason: 'session_expired' })).toBe(
      '/es/login?next=%2Fx%3Fy%3D1&reason=session_expired',
    )
  })

  it('next "/" é omitido', () => {
    expect(loginPath(undefined, { next: '/' })).toBe('/login')
  })
})

describe('homePath', () => {
  it('pt-BR é a raiz; outros com prefixo', () => {
    expect(homePath('pt-BR')).toBe('/')
    expect(homePath(undefined)).toBe('/')
    expect(homePath('es')).toBe('/es')
  })
})
