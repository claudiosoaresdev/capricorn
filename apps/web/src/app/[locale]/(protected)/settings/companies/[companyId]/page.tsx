import { redirect } from '@/i18n/navigation'
import { pageLocale } from '@/i18n/page-locale'

/** `/settings/companies/:id` abre Pessoas. */
export default async function CompanyPage({
  params,
}: PageProps<'/[locale]/settings/companies/[companyId]'>) {
  const locale = await pageLocale(params)
  const { companyId } = await params
  redirect({
    href: `/settings/companies/${encodeURIComponent(companyId)}/people`,
    locale,
  })
}
