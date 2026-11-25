import { type NextRequest, NextResponse } from 'next/server'
import createMiddleware from 'next-intl/middleware'

import { routing } from './i18n/routing'
import {
  ACCESS_COOKIE,
  clearSessionCookies,
  readSessionCookies,
  REFRESH_COOKIE,
  secureCookies,
  type TokenPair,
  writeSessionCookies,
} from './lib/session/cookies'
import {
  CURRENT_PATH_HEADER,
  isPublicPath,
  loginPath,
  splitLocale,
} from './lib/session/paths'
import { refreshSession } from './lib/session/refresh'

const intlProxy = createMiddleware(routing)

/**
 * Next 16: `middleware.ts` virou `proxy.ts`. Só páginas (as rotas /api
 * cuidam de si):
 * 1. sem o cookie do access e com o refresh → renova aqui (o único lugar de
 *    uma navegação que pode gravar cookies) e passa o par novo à renderização;
 *    renovação recusada → limpa os cookies;
 * 2. página protegida sem sessão (nem access nem refresh) → `/sign-in?next=…`
 *    no idioma do prefixo;
 * 3. o resto vai para o next-intl (locale).
 * O layout de (protected) ainda confere a sessão na API (GET /me).
 */
export default async function proxy(request: NextRequest) {
  const { locale, path } = splitLocale(request.nextUrl.pathname)
  const session = readSessionCookies(request.cookies)
  // sempre sobrescrito: o valor do navegador não vale
  request.headers.set(CURRENT_PATH_HEADER, `${path}${request.nextUrl.search}`)

  let rotated: TokenPair | undefined
  let endedCode: string | undefined
  if (!session.accessToken && session.refreshToken) {
    const outcome = await refreshSession(session.refreshToken, request.headers)
    if (outcome.ok) {
      rotated = outcome.pair
      // o next-intl repassa os cabeçalhos da requisição (Cookie incluso)
      request.cookies.set(ACCESS_COOKIE, rotated.accessToken)
      request.cookies.set(REFRESH_COOKIE, rotated.refreshToken)
    } else if (outcome.definitive) {
      endedCode = outcome.code
      request.cookies.delete(REFRESH_COOKIE)
    }
  }

  // com sessão = access OU refresh, a mesma regra do layout (que confere o
  // access na API): exigir o refresh aqui fazia laço com o login quando só o
  // access estava vivo (login → início → login…)
  const signedIn =
    request.cookies.has(ACCESS_COOKIE) || request.cookies.has(REFRESH_COOKIE)
  const response =
    !isPublicPath(path) && !signedIn
      ? NextResponse.redirect(
          new URL(
            loginPath(locale, {
              next: `${path}${request.nextUrl.search}`,
              reason: endedCode,
            }),
            request.url,
          ),
        )
      : intlProxy(request)

  const secure = secureCookies()
  if (rotated) writeSessionCookies(response.cookies, rotated, { secure })
  if (endedCode) clearSessionCookies(response.cookies, { secure })
  return response
}

export const config = {
  matcher: [
    // fora: rotas de API (/api/session, /api/backend), links dos e-mails
    // (/l/*), internos do Next e arquivos com extensão
    '/((?!api|l/|_next|_vercel|.*\\..*).*)',
  ],
}
