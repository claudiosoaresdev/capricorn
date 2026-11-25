import { describe, expect, it } from 'vitest'

import { parseServerEnv } from './env'

describe('parseServerEnv', () => {
  it('usa a API local por padrão', () => {
    expect(parseServerEnv({}).API_URL).toBe('http://localhost:3333')
  })

  it('aceita valores válidos', () => {
    const env = parseServerEnv({
      API_URL: 'https://api.capricorn.app',
      NEXTAUTH_URL: 'https://capricorn.app',
      NEXTAUTH_SECRET: 'x'.repeat(32),
    })
    expect(env.API_URL).toBe('https://api.capricorn.app')
  })

  it('lista as variáveis inválidas', () => {
    expect(() =>
      parseServerEnv({ API_URL: 'não é url', NEXTAUTH_SECRET: 'curto' }),
    ).toThrow('Variáveis de ambiente inválidas: API_URL, NEXTAUTH_SECRET')
  })
})
