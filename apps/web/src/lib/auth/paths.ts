import { defaultLocale, isLocale, type Locale } from '@/i18n/routing'

/**
 * Cabeçalho que o proxy.ts grava na requisição com o caminho atual (sem o
 * idioma, com a query): o layout protegido o usa como `next` do login.
 */
export const CURRENT_PATH_HEADER = 'x-capricorn-path'

/** Telas de entrada (grupo `(public)`), sem o prefixo de idioma. */
const PUBLIC_PATHS = [
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password',
  '/confirm-email',
  '/invites',
]

/** Separa `/en/sign-in` em `{ locale: 'en', path: '/sign-in' }`. */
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
 * Única tela de entrada aceita como `next`: quem precisa entrar para aceitar
 * um convite volta para ele.
 */
export const INVITE_PATH = '/invites'

const NEXT_BASE = new URL('http://app.invalid')

/** Caracteres de controle ASCII (o parser de URL descarta tab/CR/LF). */

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

/**
 * `next` vindo da URL: só caminho interno, nunca outra origem (`//host`,
 * `/\\host`, `/\t/host`, URL absoluta → open redirect) nem tela de entrada
 * (exceto `/invites`, sem a query). Devolve o caminho normalizado
 * (pathname + search + hash), não a entrada.
 */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || CONTROL_CHARS.test(value)) {
    return null
  }
  if (value.startsWith('//') || value.startsWith('/\\')) return null

  let url: URL
  try {
    url = new URL(value, NEXT_BASE)
  } catch {
    return null
  }
  if (url.origin !== NEXT_BASE.origin) return null
  // a normalização pode gerar `//host` (ex.: `/.//evil.com`): protocolo
  // relativo na hora de navegar
  if (url.pathname.startsWith('//') || url.pathname.startsWith('/\\')) {
    return null
  }
  const { path } = splitLocale(url.pathname)
  // aceitar convite depois de entrar: o token fica no store de UI, nunca na
  // URL — por isso a query some
  if (path === INVITE_PATH) return url.pathname
  if (isPublicPath(path)) return null
  return `${url.pathname}${url.search}${url.hash}`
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
  return `${prefix}/sign-in${search}`
}

/** Caminho de uma tela de entrada levando o `next` (já validado) adiante. */
export function withNext(path: string, next: string | null): string {
  return next ? `${path}?${new URLSearchParams({ next })}` : path
}
