import { getTranslations } from 'next-intl/server'

import { LocaleSwitcher } from '@/components/locale-switcher'
import { ThemeToggle } from '@/components/theme-toggle'
import { pageLocale } from '@/i18n/page-locale'

import { AccountSummary } from './_components/account-summary'

export async function generateMetadata({ params }: PageProps<'/[locale]'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'dashboard' })
  return { title: t('title') }
}

// Placeholder do início; a sessão é exigida pelo proxy e pelo layout do grupo.
export default async function DashboardPage({
  params,
}: PageProps<'/[locale]'>) {
  await pageLocale(params)
  const t = await getTranslations('dashboard')

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 p-12">
      <h1 className="font-display text-2xl font-bold tracking-tight">
        {t('title')}
      </h1>
      <AccountSummary />
      <div className="flex gap-2">
        <ThemeToggle />
        <LocaleSwitcher />
      </div>
    </main>
  )
}
