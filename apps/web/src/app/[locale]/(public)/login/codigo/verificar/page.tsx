import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'
import { safeNextPath } from '@/lib/session/paths'
import { firstParam } from '@/lib/session/search-param'

import { VerifyCodeForm } from './_components/verify-code-form'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/login/codigo/verificar'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'loginCode.verify' })
  return { title: t('title') }
}

export default async function VerifyLoginCodePage({
  params,
  searchParams,
}: PageProps<'/[locale]/login/codigo/verificar'>) {
  await pageLocale(params)
  const query = await searchParams
  return <VerifyCodeForm next={safeNextPath(firstParam(query.next))} />
}
