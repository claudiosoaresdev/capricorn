/** Telas de uma empresa nas Configurações. */
export type CompanyPage = 'pessoas' | 'permissoes'

export const companyHref = (companyId: string, page: CompanyPage) =>
  `/configuracoes/empresas/${encodeURIComponent(companyId)}/${page}`

const COMPANY_PATH = /^\/configuracoes\/empresas\/[^/]+(\/.*)?$/

/**
 * A mesma tela em outra empresa (`/configuracoes/empresas/c1/permissoes` →
 * `…/c2/permissoes`), ou `null` fora das telas de empresa.
 */
export function samePageInCompany(
  pathname: string,
  companyId: string,
): string | null {
  const match = COMPANY_PATH.exec(pathname)
  return match
    ? `/configuracoes/empresas/${encodeURIComponent(companyId)}${match[1] ?? ''}`
    : null
}
