import { describe, expect, it } from 'vitest'

import { companyHref, samePageInCompany } from './paths'

describe('caminhos da empresa', () => {
  it('companyHref codifica o id', () => {
    expect(companyHref('c 1', 'pessoas')).toBe(
      '/configuracoes/empresas/c%201/pessoas',
    )
  })

  it('samePageInCompany troca só o id; fora das telas de empresa é null', () => {
    expect(
      samePageInCompany('/configuracoes/empresas/c1/permissoes', 'c2'),
    ).toBe('/configuracoes/empresas/c2/permissoes')
    expect(samePageInCompany('/configuracoes/empresas/c1', 'c2')).toBe(
      '/configuracoes/empresas/c2',
    )
    expect(samePageInCompany('/configuracoes/perfil', 'c2')).toBeNull()
    expect(samePageInCompany('/', 'c2')).toBeNull()
  })
})
