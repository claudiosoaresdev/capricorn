import { getTranslations } from 'next-intl/server'

import { redirect } from '@/i18n/navigation'
import { pageLocale } from '@/i18n/page-locale'
import { getServerSession } from '@/lib/session/server-session'

import { AccountSummary } from './_components/account-summary'

export async function generateMetadata({ params }: PageProps<'/[locale]'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'dashboard' })
  return { title: t('title') }
}

// Placeholder do início; a sessão é exigida pelo proxy e pelo layout do grupo.
// Sem empresa ainda → "Criar a empresa" (passo 2 de 2 do cadastro).
export default async function DashboardPage({
  params,
}: PageProps<'/[locale]'>) {
  const locale = await pageLocale(params)
  const session = await getServerSession()
  if (session.status === 'authenticated' && session.me.companies.length === 0) {
    redirect({ href: '/companies/new', locale })
  }
  const t = await getTranslations('dashboard')

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-10 sm:px-8">
      <h1 className="font-display text-2xl font-bold tracking-tight text-text">
        {t('title')}
      </h1>
      <AccountSummary />
      <p className="text-base text-text-muted">{t('description')}</p>
    </div>
  )
}
