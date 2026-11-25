import { describe, expect, it } from 'vitest'

import { noReferrerHeaders, tokenPagePaths } from './security-headers'

describe('noReferrerHeaders', () => {
  const rules = noReferrerHeaders()
  const sources = rules.map((rule) => rule.source)

  it('páginas com token, em todos os locales (com e sem prefixo)', () => {
    expect(tokenPagePaths).toEqual([
      '/confirmar-email',
      '/redefinir-senha',
      '/convite',
    ])
    for (const path of tokenPagePaths) {
      expect(sources).toContain(path)
      expect(sources).toContain(`/en${path}`)
      expect(sources).toContain(`/es${path}`)
      expect(sources).toContain(`/pt-BR${path}`)
    }
  })

  it('links dos e-mails (/l/*)', () => {
    expect(sources).toContain('/l/:target')
  })

  it('todas com Referrer-Policy: no-referrer', () => {
    for (const rule of rules) {
      expect(rule.headers).toEqual([
        { key: 'Referrer-Policy', value: 'no-referrer' },
      ])
    }
  })
})
