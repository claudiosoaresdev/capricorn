import createMiddleware from 'next-intl/middleware'

import { routing } from './i18n/routing'

/**
 * Next 16: `middleware.ts` virou `proxy.ts`. Só o idioma (next-intl): a
 * sessão vive no navegador (access em memória, refresh no cookie httpOnly da
 * API) e quem confere é o `SessionGate` da área logada.
 */
export default createMiddleware(routing)

export const config = {
  matcher: [
    // fora: internos do Next e arquivos com extensão
    '/((?!_next|_vercel|.*\\..*).*)',
  ],
}
