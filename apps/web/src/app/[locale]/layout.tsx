import type { Metadata } from 'next'
import { Anybody, Geist, JetBrains_Mono } from 'next/font/google'
import { getMessages, getTimeZone, getTranslations } from 'next-intl/server'

import { Providers } from '@/components/providers'
import { pageLocale } from '@/i18n/page-locale'
import { routing } from '@/i18n/routing'
import { cn } from '@/lib/utils'

import '../globals.css'

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' })
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
})
const anybody = Anybody({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-anybody',
})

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
      className={cn(geist.variable, jetbrainsMono.variable, anybody.variable)}
    >
      <body>
        <Providers locale={locale} messages={messages} timeZone={timeZone}>
          {children}
        </Providers>
      </body>
    </html>
  )
}
