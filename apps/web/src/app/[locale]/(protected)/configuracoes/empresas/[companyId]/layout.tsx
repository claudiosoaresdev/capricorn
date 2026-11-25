import { notFound } from 'next/navigation'

import { pageLocale } from '@/i18n/page-locale'
import { getServerSession } from '@/lib/session/server-session'

/**
 * Telas de uma empresa: a empresa vem da URL e precisa ser da pessoa (o `/me`
 * da sessão, já pedido pelo layout da área logada). Sem vínculo → 404, como
 * a API (`/companies/:companyId/*` responde 404 sem vínculo).
 */
export default async function CompanyLayout({
  children,
  params,
}: LayoutProps<'/[locale]/configuracoes/empresas/[companyId]'>) {
  await pageLocale(params)
  const { companyId } = await params
  const session = await getServerSession()
  if (
    session.status === 'authenticated' &&
    !session.me.companies.some((company) => company.companyId === companyId)
  ) {
    notFound()
  }
  return children
}
