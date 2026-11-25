import { NextResponse } from 'next/server'
import createMiddleware from 'next-intl/middleware'

import { auth } from './auth'
import { routing } from './i18n/routing'
import {
  CURRENT_PATH_HEADER,
  isPublicPath,
  loginPath,
  splitLocale,
} from './lib/auth/paths'

const intlProxy = createMiddleware(routing)

/**
 * Next 16: `middleware.ts` virou `proxy.ts`. Só páginas:
 * 1. o `auth()` do next-auth lê a sessão e, com o access perto de vencer,
 *    renova (callback `jwt`) e grava o cookie novo na resposta;
 * 2. página protegida sem sessão (ou sessão encerrada pela API) →
 *    `/sign-in?next=…&reason=…` no idioma do prefixo;
 * 3. o resto vai para o next-intl (locale).
 * O layout de (protected) ainda confere a sessão na API (GET /me).
 */
export default auth((request) => {
  const { locale, path } = splitLocale(request.nextUrl.pathname)
  // sempre sobrescrito: o valor do navegador não vale
  request.headers.set(CURRENT_PATH_HEADER, `${path}${request.nextUrl.search}`)

  const session = request.auth
  const signedIn = Boolean(session?.accessToken) && !session?.error
  if (!isPublicPath(path) && !signedIn) {
    return NextResponse.redirect(
      new URL(
        loginPath(locale, {
          next: `${path}${request.nextUrl.search}`,
          reason: session?.error,
        }),
        request.url,
      ),
    )
  }
  return intlProxy(request)
})

export const config = {
  matcher: [
    // fora: rotas do next-auth (/auth/*), internos do Next e arquivos com
    // extensão
    '/((?!auth/|_next|_vercel|.*\\..*).*)',
  ],
}
