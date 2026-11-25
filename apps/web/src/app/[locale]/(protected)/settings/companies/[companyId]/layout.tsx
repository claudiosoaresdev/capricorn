import { pageLocale } from '@/i18n/page-locale'

import { CompanyGuard } from './_components/company-guard'

/** Telas de uma empresa: só para quem tem vínculo com ela (ver `CompanyGuard`). */
export default async function CompanyLayout({
  children,
  params,
}: LayoutProps<'/[locale]/settings/companies/[companyId]'>) {
  await pageLocale(params)
  const { companyId } = await params
  return <CompanyGuard companyId={companyId}>{children}</CompanyGuard>
}
