import axios from 'axios'

/**
 * Busca o access token da sessão atual. O W2 registra a implementação
 * (next-auth `getSession()`); sem provedor, as chamadas saem sem token.
 */
type AccessTokenProvider = () => Promise<string | null | undefined>

let accessTokenProvider: AccessTokenProvider | null = null

export function setAccessTokenProvider(provider: AccessTokenProvider | null) {
  accessTokenProvider = provider
}

/**
 * Cliente da API para o navegador. Passa pelo proxy `/api/backend/*`
 * (rewrite do next.config.ts), então não precisa de CORS na API.
 * Só hooks (`src/hooks`) usam este cliente; componentes nunca o chamam.
 */
export const api = axios.create({
  baseURL: '/api/backend',
  headers: { Accept: 'application/json' },
})

api.interceptors.request.use(async (config) => {
  // TODO(W2): ligar ao next-auth via setAccessTokenProvider.
  const token = await accessTokenProvider?.()
  if (token) config.headers.set('Authorization', `Bearer ${token}`)
  return config
})
