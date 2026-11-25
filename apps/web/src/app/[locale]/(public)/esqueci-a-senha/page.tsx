import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { ForgotPasswordForm } from './_components/forgot-password-form'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/esqueci-a-senha'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'forgotPassword' })
  return { title: t('title') }
}

export default async function ForgotPasswordPage({
  params,
}: PageProps<'/[locale]/esqueci-a-senha'>) {
  await pageLocale(params)
  return <ForgotPasswordForm />
}
