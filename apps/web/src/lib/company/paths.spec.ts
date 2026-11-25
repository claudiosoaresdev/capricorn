import { describe, expect, it } from 'vitest'

import { companyHref, samePageInCompany } from './paths'

describe('caminhos da empresa', () => {
  it('companyHref codifica o id', () => {
    expect(companyHref('c 1', 'people')).toBe(
      '/settings/companies/c%201/people',
    )
  })

  it('samePageInCompany troca só o id; fora das telas de empresa é null', () => {
    expect(samePageInCompany('/settings/companies/c1/permissions', 'c2')).toBe(
      '/settings/companies/c2/permissions',
    )
    expect(samePageInCompany('/settings/companies/c1', 'c2')).toBe(
      '/settings/companies/c2',
    )
    expect(samePageInCompany('/settings/profile', 'c2')).toBeNull()
    expect(samePageInCompany('/', 'c2')).toBeNull()
  })
})
