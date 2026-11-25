import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { PeopleView } from './_components/people-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/settings/companies/[companyId]/people'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'company.people' })
  return { title: t('title') }
}

export default async function PeoplePage({
  params,
}: PageProps<'/[locale]/settings/companies/[companyId]/people'>) {
  await pageLocale(params)
  const { companyId } = await params
  return <PeopleView companyId={companyId} />
}
