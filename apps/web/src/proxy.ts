import { type NextRequest, NextResponse } from 'next/server'
import createMiddleware from 'next-intl/middleware'

import { routing } from './i18n/routing'

const intlProxy = createMiddleware(routing)

/**
 * Next 16: `middleware.ts` virou `proxy.ts`.
 * - /api/backend/*: segue para a rewrite do next.config.ts. Passar por aqui
 *   repassa os cabeçalhos x-forwarded-* (IP do cliente) para a API, que a
 *   rewrite sozinha não envia; a API precisa de TRUST_PROXY=true.
 * - demais páginas: resolve o locale (next-intl).
 * TODO(W2): proteger o grupo (protected) com a sessão do next-auth.
 */
export default function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api/backend/')) {
    return NextResponse.next({ request: { headers: request.headers } })
  }
  return intlProxy(request)
}

export const config = {
  matcher: [
    '/api/backend/:path*',
    // fora: outras rotas de API (/api/auth), links dos e-mails (/l/*),
    // internos do Next e arquivos com extensão
    '/((?!api|l/|_next|_vercel|.*\\..*).*)',
  ],
}
