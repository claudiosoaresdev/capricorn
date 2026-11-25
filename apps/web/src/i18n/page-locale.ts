import { notFound } from 'next/navigation'
import { setRequestLocale } from 'next-intl/server'

import { isLocale, type Locale } from './routing'

/**
 * Lê o locale dos params de uma página/layout em `[locale]`, responde 404 se
 * não for suportado e liga a renderização estática do next-intl.
 */
export async function pageLocale(
  params: Promise<{ locale: string }>,
): Promise<Locale> {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)
  return locale
}
