/**
 * Rotas da API que emitem, trocam ou encerram tokens: só as rotas
 * `/api/session/*` (que guardam os tokens em cookies httpOnly) podem chamá-las.
 * Pelo BFF a resposta traria tokens para o JavaScript da página.
 */
const SESSION_ONLY = new Set([
  'auth/login',
  'auth/login/code/verify',
  'auth/2fa/verify',
  'auth/refresh',
  'auth/pairing/redeem',
  'auth/logout',
  'invites/accept',
])

/**
 * Rotas públicas: vão sem bearer e sem renovar. Um 401 delas (link inválido)
 * não tem nada a ver com a sessão e não deve gastar o refresh token.
 */
const PUBLIC = new Set([
  'auth/signup',
  'auth/verify-email',
  'auth/password/forgot',
  'auth/password/reset',
  'auth/login/code/request',
  'invites/preview',
])

export type BffRoute = 'blocked' | 'public' | 'session'

/** Classifica os segmentos do BFF (`[...path]`). */
export function classifyBffPath(segments: string[]): BffRoute {
  if (
    segments.length === 0 ||
    segments.some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    return 'blocked'
  }
  const path = segments.join('/').toLowerCase()
  if (SESSION_ONLY.has(path)) return 'blocked'
  if (PUBLIC.has(path)) return 'public'
  return 'session'
}
