import { type NextRequest, NextResponse } from 'next/server'
import createMiddleware from 'next-intl/middleware'

import { routing } from './i18n/routing'
import { backendRequestHeaders } from './lib/client-ip'
import { parseServerEnv } from './lib/env'

const env = parseServerEnv(process.env)
const intlProxy = createMiddleware(routing)

/**
 * Next 16: `middleware.ts` virou `proxy.ts`.
 * - /api/backend/*: segue para a rewrite do next.config.ts com os cabeçalhos
 *   de IP limpos. X-Forwarded-For só vai para a API quando vem de fonte
 *   confiável (TRUSTED_IP_HEADER ou TRUSTED_PROXY_HOPS); o valor enviado pelo
 *   cliente é sempre descartado. Na API, TRUST_PROXY = IP(s)/CIDR(s) deste
 *   servidor Next (ex.: `10.0.0.5`), não `true`: assim só o Next pode dizer
 *   o IP do cliente e quem chama a API direto não falsifica o cabeçalho.
 * - demais páginas: resolve o locale (next-intl).
 * TODO(W2): proteger o grupo (protected) com a sessão do next-auth.
 */
export default function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api/backend/')) {
    return NextResponse.next({
      request: { headers: backendRequestHeaders(request.headers, env) },
    })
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
