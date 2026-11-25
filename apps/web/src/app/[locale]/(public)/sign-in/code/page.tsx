import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'
import { safeNextPath } from '@/lib/session/paths'
import { firstParam } from '@/lib/session/search-param'

import { RequestCodeForm } from './_components/request-code-form'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/sign-in/code'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'loginCode.request' })
  return { title: t('title') }
}

export default async function LoginCodePage({
  params,
  searchParams,
}: PageProps<'/[locale]/sign-in/code'>) {
  await pageLocale(params)
  const query = await searchParams
  return <RequestCodeForm next={safeNextPath(firstParam(query.next))} />
}
