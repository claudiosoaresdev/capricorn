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

/**
 * Todas as rotas: a página não abre dentro de iframe de ninguém
 * (clickjacking; `X-Frame-Options` para navegadores antigos, CSP
 * `frame-ancestors` para os atuais) e o navegador não adivinha o tipo do
 * conteúdo. Usado em `next.config.ts`.
 */
export function securityHeaders(): HeaderRule[] {
  return [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
      ],
    },
  ]
}
