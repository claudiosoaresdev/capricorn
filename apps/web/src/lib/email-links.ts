/**
 * Links dos e-mails da API (`${APP_URL}/l/<alvo>?…`) → páginas do app.
 * Slugs em pt-BR, iguais em todos os idiomas (o locale vem do prefixo).
 */
export const emailLinkTargets = {
  verify: '/confirm-email',
  reset: '/reset-password',
  invite: '/invites',
  login: '/sign-in',
  'forgot-password': '/forgot-password',
} as const

export type EmailLinkTarget = keyof typeof emailLinkTargets

/** Caminho de destino com a query preservada, ou null se o alvo não existe. */
export function resolveEmailLink(
  target: string,
  search: string,
): string | null {
  if (!Object.hasOwn(emailLinkTargets, target)) return null
  const path = emailLinkTargets[target as EmailLinkTarget]
  return search ? `${path}${search.startsWith('?') ? '' : '?'}${search}` : path
}
