import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { AccountSummary } from './_components/account-summary'
import { NoCompanyRedirect } from './_components/no-company-redirect'

export async function generateMetadata({ params }: PageProps<'/[locale]'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'dashboard' })
  return { title: t('title') }
}

// Placeholder do início; a sessão é exigida pelo layout do grupo.
export default async function DashboardPage({
  params,
}: PageProps<'/[locale]'>) {
  await pageLocale(params)
  const t = await getTranslations('dashboard')

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-10 sm:px-8">
      <h1 className="font-display text-2xl font-bold tracking-tight text-text">
        {t('title')}
      </h1>
      <NoCompanyRedirect />
      <AccountSummary />
      <p className="text-base text-text-muted">{t('description')}</p>
    </div>
  )
}
