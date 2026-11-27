/** Telas de uma empresa nas Configurações. */
export type CompanyPage = 'people' | 'permissions'

export const companyHref = (companyId: string, page: CompanyPage) =>
  `/settings/companies/${encodeURIComponent(companyId)}/${page}`

const COMPANY_PATH = /^\/settings\/companies\/[^/]+(\/.*)?$/

/**
 * A mesma tela em outra empresa (`/settings/companies/c1/permissions` →
 * `…/c2/permissions`), ou `null` fora das telas de empresa.
 */
export function samePageInCompany(
  pathname: string,
  companyId: string,
): string | null {
  const match = COMPANY_PATH.exec(pathname)
  return match
    ? `/settings/companies/${encodeURIComponent(companyId)}${match[1] ?? ''}`
    : null
}

/** Ficha do agente. */
export const agentHref = (agentId: string) =>
  `/agents/${encodeURIComponent(agentId)}`

/** Chat com o agente num projeto; sem projeto, a ficha. */
export const agentChatHref = (agentId: string, projectId: string | null) =>
  projectId
    ? `/projects/${encodeURIComponent(projectId)}/agents/${encodeURIComponent(agentId)}`
    : agentHref(agentId)
