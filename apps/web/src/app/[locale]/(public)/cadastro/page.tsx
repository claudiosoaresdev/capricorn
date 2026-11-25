import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { SignUpForm } from './_components/sign-up-form'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/cadastro'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'signUp' })
  return { title: t('title') }
}

export default async function SignUpPage({
  params,
}: PageProps<'/[locale]/cadastro'>) {
  await pageLocale(params)
  return <SignUpForm />
}
