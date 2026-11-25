import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'
import { safeNextPath } from '@/lib/session/paths'
import { firstParam } from '@/lib/session/search-param'

import { LoginForm } from './_components/login-form'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/sign-in'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'login' })
  return { title: t('title') }
}

export default async function LoginPage({
  params,
  searchParams,
}: PageProps<'/[locale]/sign-in'>) {
  await pageLocale(params)
  const query = await searchParams

  return (
    <LoginForm
      next={safeNextPath(firstParam(query.next))}
      reason={firstParam(query.reason)}
    />
  )
}
