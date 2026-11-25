// relativo: também é carregado pelo next.config.ts
import { locales } from '../i18n/routing'
import { emailLinkTargets } from './email-links'

/** Páginas que recebem token na URL (links dos e-mails). */
export const tokenPagePaths = [
  emailLinkTargets.verify,
  emailLinkTargets.reset,
  emailLinkTargets.invite,
]

type HeaderRule = {
  source: string
  headers: { key: string; value: string }[]
}

/**
 * Spec §7.9: páginas com token e os links `/l/*` não mandam Referer, para o
 * token da URL não vazar para outra origem. Usado em `next.config.ts`.
 */
export function noReferrerHeaders(): HeaderRule[] {
  const headers = [{ key: 'Referrer-Policy', value: 'no-referrer' }]
  const prefixes = ['', ...locales.map((locale) => `/${locale}`)]
  return [
    ...prefixes.flatMap((prefix) =>
      tokenPagePaths.map((path) => ({ source: `${prefix}${path}`, headers })),
    ),
    { source: '/l/:target', headers },
  ]
}
