import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { AuthResult } from '@/components/auth/auth-result'
import { pageLocale } from '@/i18n/page-locale'

import { AcceptInviteView } from './_components/accept-invite-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/invites'>): Promise<Metadata> {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'invite' })
  // o cabeçalho Referrer-Policy vem do next.config.ts; a meta reforça
  return { title: t('metaTitle'), referrer: 'no-referrer' }
}

export default async function InvitePage({
  params,
}: PageProps<'/[locale]/invites'>) {
  await pageLocale(params)
  const t = await getTranslations('invite')
  // o token vem da query, lida no cliente (a página continua estática)
  return (
    <Suspense fallback={<AuthResult icon="pending" title={t('loading')} />}>
      <AcceptInviteView />
    </Suspense>
  )
}
