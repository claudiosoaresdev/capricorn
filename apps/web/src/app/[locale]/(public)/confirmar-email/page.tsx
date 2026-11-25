import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { AuthResult } from '@/components/auth/auth-result'
import { pageLocale } from '@/i18n/page-locale'

import { VerifyEmailView } from './_components/verify-email-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/confirmar-email'>): Promise<Metadata> {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'verifyEmail' })
  // o cabeçalho Referrer-Policy vem do next.config.ts; a meta reforça
  return { title: t('title'), referrer: 'no-referrer' }
}

export default async function VerifyEmailPage({
  params,
}: PageProps<'/[locale]/confirmar-email'>) {
  await pageLocale(params)
  const t = await getTranslations('verifyEmail.verifying')
  // o token vem da query, lida no cliente (a página continua estática)
  return (
    <Suspense
      fallback={
        <AuthResult
          icon="pending"
          title={t('title')}
          description={t('description')}
        />
      }
    >
      <VerifyEmailView />
    </Suspense>
  )
}
