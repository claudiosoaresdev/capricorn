import { getTranslations } from 'next-intl/server'

import { LocaleSwitcher } from '@/components/locale-switcher'
import { ThemeToggle } from '@/components/theme-toggle'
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

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 p-12">
      <h1 className="font-display text-2xl font-bold tracking-tight">
        {t('title')}
      </h1>
      <div className="flex gap-2">
        <ThemeToggle />
        <LocaleSwitcher />
      </div>
    </main>
  )
}
