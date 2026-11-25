import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { PeopleView } from './_components/people-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/configuracoes/empresas/[companyId]/pessoas'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'company.people' })
  return { title: t('title') }
}

export default async function PeoplePage({
  params,
}: PageProps<'/[locale]/configuracoes/empresas/[companyId]/pessoas'>) {
  await pageLocale(params)
  const { companyId } = await params
  return <PeopleView companyId={companyId} />
}
