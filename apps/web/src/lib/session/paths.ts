import { defaultLocale, isLocale, type Locale } from '@/i18n/routing'

/** Telas de entrada (grupo `(public)`), sem o prefixo de idioma. */
const PUBLIC_PATHS = [
  '/login',
  '/cadastro',
  '/esqueci-a-senha',
  '/redefinir-senha',
  '/confirmar-email',
  '/convite',
]

/** Separa `/en/login` em `{ locale: 'en', path: '/login' }`. */
export function splitLocale(pathname: string): {
  locale: Locale | undefined
  path: string
} {
  const [, first = '', ...rest] = pathname.split('/')
  if (isLocale(first)) {
    return { locale: first, path: `/${rest.join('/')}` }
  }
  return { locale: undefined, path: pathname || '/' }
}

export function isPublicPath(path: string): boolean {
  return PUBLIC_PATHS.some(
    (publicPath) => path === publicPath || path.startsWith(`${publicPath}/`),
  )
}

/**
 * `next` vindo da URL: só caminho interno (`/x`), nunca `//host`, `/\host`
 * ou URL absoluta (open redirect), nem uma tela de entrada.
 */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/')) return null
  if (value.startsWith('//') || value.startsWith('/\\')) return null
  const { pathname } = new URL(value, 'http://app.invalid')
  if (isPublicPath(pathname)) return null
  return value
}

/** Início (dashboard) no idioma (pt-BR sem prefixo). */
export function homePath(locale: Locale | undefined): string {
  return locale && locale !== defaultLocale ? `/${locale}` : '/'
}

type LoginPathOptions = { next?: string | null; reason?: string | null }

/** Caminho da tela de login no idioma (pt-BR sem prefixo). */
export function loginPath(
  locale: Locale | undefined,
  { next, reason }: LoginPathOptions = {},
): string {
  const prefix = locale && locale !== defaultLocale ? `/${locale}` : ''
  const query = new URLSearchParams()
  if (next && next !== '/') query.set('next', next)
  if (reason) query.set('reason', reason)
  const search = query.size > 0 ? `?${query.toString()}` : ''
  return `${prefix}/login${search}`
}
