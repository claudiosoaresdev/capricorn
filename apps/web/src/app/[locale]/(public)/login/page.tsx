import { getTranslations } from 'next-intl/server'

import { AuthHeader } from '@/components/auth/auth-header'
import { pageLocale } from '@/i18n/page-locale'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/login'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'login' })
  return { title: t('title') }
}

// TODO(W3): formulário de login (shell de entrada do Paper).
export default async function LoginPage({
  params,
}: PageProps<'/[locale]/login'>) {
  await pageLocale(params)
  const t = await getTranslations('login')

  return <AuthHeader title={t('title')} />
}
