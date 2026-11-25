import { defineRouting } from 'next-intl/routing'

export const locales = ['pt-BR', 'en', 'es'] as const
export type Locale = (typeof locales)[number]
export const defaultLocale: Locale = 'pt-BR'

/**
 * Locale no prefixo da URL; pt-BR (padrão) fica sem prefixo:
 * `/login` (pt-BR), `/en/login`, `/es/login`.
 */
export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: 'as-needed',
})

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value)
}
