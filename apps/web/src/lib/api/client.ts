import axios, {
  type AxiosError,
  type InternalAxiosRequestConfig,
  isAxiosError,
} from 'axios'

import { accessToken, renewAccessToken } from './access-token'
import { notifySessionEnded } from './session-ended'

/**
 * Rotas públicas da API: vão sem Bearer e um 401 delas (link inválido) nada
 * tem a ver com a sessão — não renova nem encerra.
 */
const PUBLIC_PATHS = new Set([
  '/auth/signup',
  '/auth/verify-email',
  '/auth/password/forgot',
  '/auth/password/reset',
  '/auth/login/code/request',
  '/invites/preview',
])

/** 401 que um access novo resolve (JWT vencido ou sessão parada). */
const RENEWABLE = new Set(['invalid_token', 'session_expired'])

type RetriableConfig = InternalAxiosRequestConfig & { _renewed?: boolean }

function pathOf(url: string | undefined): string {
  return (url ?? '').split('?')[0] ?? ''
}

/**
 * Cliente da API para o navegador: chama a API direto (`PUBLIC_API_URL`,
 * definido em `setApiBaseUrl` pelos providers) com o access token da sessão
 * do next-auth no `Authorization`. 401 de token vencido → renova uma vez e
 * repete; sessão encerrada → avisa o `SessionEndedListener`. Só hooks
 * (`src/hooks`) usam este cliente; componentes nunca o chamam.
 */
export const api = axios.create({ headers: { Accept: 'application/json' } })

export function setApiBaseUrl(baseURL: string) {
  api.defaults.baseURL = baseURL
}

api.interceptors.request.use(async (config: RetriableConfig) => {
  // a repetição já leva o access novo
  if (config._renewed || PUBLIC_PATHS.has(pathOf(config.url))) return config
  const token = await accessToken()
  if (token) config.headers.set('Authorization', `Bearer ${token}`)
  return config
})

function errorCode(error: AxiosError): unknown {
  const data: unknown = error.response?.data
  return typeof data === 'object' && data !== null && 'code' in data
    ? data.code
    : undefined
}

api.interceptors.response.use(undefined, async (error: unknown) => {
  if (!isAxiosError(error) || error.response?.status !== 401) throw error
  const config = error.config as RetriableConfig | undefined
  if (!config?.headers.has('Authorization')) throw error

  const code = errorCode(error)
  if (code === 'session_revoked') {
    notifySessionEnded(code)
    throw error
  }
  if (typeof code !== 'string' || !RENEWABLE.has(code) || config._renewed) {
    throw error
  }
  const token = await renewAccessToken()
  if (!token) throw error
  config._renewed = true
  config.headers.set('Authorization', `Bearer ${token}`)
  return api.request(config)
})
