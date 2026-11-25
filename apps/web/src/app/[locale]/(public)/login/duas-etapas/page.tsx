import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'
import { safeNextPath } from '@/lib/session/paths'
import { firstParam } from '@/lib/session/search-param'

import { TwoFactorForm } from './_components/two-factor-form'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/login/duas-etapas'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'twoFactor' })
  return { title: t('title') }
}

export default async function TwoFactorPage({
  params,
  searchParams,
}: PageProps<'/[locale]/login/duas-etapas'>) {
  await pageLocale(params)
  const query = await searchParams
  return <TwoFactorForm next={safeNextPath(firstParam(query.next))} />
}
