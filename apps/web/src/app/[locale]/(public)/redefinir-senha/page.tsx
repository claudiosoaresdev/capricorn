import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { ResetPasswordForm } from './_components/reset-password-form'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/redefinir-senha'>): Promise<Metadata> {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'resetPassword' })
  // o cabeçalho Referrer-Policy vem do next.config.ts; a meta reforça
  return { title: t('title'), referrer: 'no-referrer' }
}

export default async function ResetPasswordPage({
  params,
}: PageProps<'/[locale]/redefinir-senha'>) {
  await pageLocale(params)
  // o token vem da query, lida no cliente (a página continua estática)
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  )
}
