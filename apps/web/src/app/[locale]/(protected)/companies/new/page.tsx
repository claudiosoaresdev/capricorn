import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { CreateCompanyView } from './_components/create-company-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/companies/new'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'company.create' })
  return { title: t('title') }
}

export default async function CreateCompanyPage({
  params,
}: PageProps<'/[locale]/companies/new'>) {
  await pageLocale(params)
  return <CreateCompanyView />
}
