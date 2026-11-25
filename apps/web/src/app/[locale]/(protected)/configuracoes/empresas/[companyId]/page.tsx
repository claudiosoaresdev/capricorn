import { redirect } from '@/i18n/navigation'
import { pageLocale } from '@/i18n/page-locale'

/** `/configuracoes/empresas/:id` abre Pessoas. */
export default async function CompanyPage({
  params,
}: PageProps<'/[locale]/configuracoes/empresas/[companyId]'>) {
  const locale = await pageLocale(params)
  const { companyId } = await params
  redirect({
    href: `/configuracoes/empresas/${encodeURIComponent(companyId)}/pessoas`,
    locale,
  })
}
