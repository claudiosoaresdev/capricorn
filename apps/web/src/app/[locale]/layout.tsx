import type { Metadata } from 'next'
import { getMessages, getTimeZone, getTranslations } from 'next-intl/server'

import { serverEnv } from '@capricorn/env/web'

import { Providers } from '@/components/providers'
import { pageLocale } from '@/i18n/page-locale'
import { routing } from '@/i18n/routing'

import { fontVariables } from '../fonts'

import '../globals.css'

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

export async function generateMetadata({
  params,
}: LayoutProps<'/[locale]'>): Promise<Metadata> {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'common' })
  return { title: { default: t('appName'), template: `%s · ${t('appName')}` } }
}

export default async function LocaleLayout({
  children,
  params,
}: LayoutProps<'/[locale]'>) {
  const locale = await pageLocale(params)

  const [messages, timeZone] = await Promise.all([getMessages(), getTimeZone()])

  return (
    <html
      lang={locale}
      // next-themes ajusta class/data-theme antes da hidratação
      suppressHydrationWarning
      className={fontVariables}
    >
      <body>
        <Providers
          apiUrl={serverEnv().PUBLIC_API_URL}
          locale={locale}
          messages={messages}
          timeZone={timeZone}
        >
          {children}
        </Providers>
      </body>
    </html>
  )
}
