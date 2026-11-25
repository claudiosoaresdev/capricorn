/**
 * Links dos e-mails da API (`${APP_URL}/l/<alvo>?…`) → páginas do app.
 * Slugs em pt-BR, iguais em todos os idiomas (o locale vem do prefixo).
 */
export const emailLinkTargets = {
  verify: '/confirmar-email',
  reset: '/redefinir-senha',
  invite: '/convite',
  login: '/login',
  'forgot-password': '/esqueci-a-senha',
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
