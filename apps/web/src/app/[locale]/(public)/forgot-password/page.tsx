import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { ForgotPasswordForm } from './_components/forgot-password-form'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/forgot-password'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'forgotPassword' })
  return { title: t('title') }
}

export default async function ForgotPasswordPage({
  params,
}: PageProps<'/[locale]/forgot-password'>) {
  await pageLocale(params)
  return <ForgotPasswordForm />
}
