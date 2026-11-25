import axios, {
  type AxiosError,
  type InternalAxiosRequestConfig,
  isAxiosError,
} from 'axios'

import { useAuthStore } from '@/stores/auth-store'

import { notifySessionEnded } from './session-ended'

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Vai sem Bearer e sem renovar (rotas públicas, o próprio refresh). */
    skipAuth?: boolean
  }
}

/**
 * Rotas públicas da API: vão sem Bearer e um 401 delas (link inválido) nada
 * tem a ver com a sessão — não renova nem encerra.
 */
const PUBLIC_PATHS = new Set([
  '/auth/signup',
  '/auth/verify-email',
  '/auth/password/forgot',
  '/auth/password/reset',
  '/auth/login',
  '/auth/login/code/request',
  '/auth/login/code/verify',
  '/auth/2fa/verify',
  '/auth/refresh',
  '/invites/preview',
])

/** 401 que um access novo resolve (JWT vencido ou sessão parada). */
const RENEWABLE = new Set(['invalid_token', 'session_expired'])

/** Renova antes de mandar um access que venceria no caminho. */
const EXPIRY_MARGIN_MS = 30_000

type RetriableConfig = InternalAxiosRequestConfig & { _renewed?: boolean }

function pathOf(url: string | undefined): string {
  return (url ?? '').split('?')[0] ?? ''
}

function isPublic(config: InternalAxiosRequestConfig): boolean {
  return config.skipAuth === true || PUBLIC_PATHS.has(pathOf(config.url))
}

/**
 * Instância única do axios para a API (`PUBLIC_API_URL`, definida pelos
 * providers em `setApiBaseUrl`), com `withCredentials` para o cookie httpOnly
 * do refresh (`cap_refresh`, só lido em `/auth/*`). Só os services
 * (`src/services`) a usam; componentes e hooks nunca chamam o axios direto.
 */
export const api = axios.create({
  headers: { Accept: 'application/json' },
  withCredentials: true,
})

export function setApiBaseUrl(baseURL: string) {
  api.defaults.baseURL = baseURL
}

type TokenReply = { accessToken: string; expiresIn: number }

/** Resultado da renovação: `null` = a API recusou (a sessão acabou). */
let refreshing: Promise<string | null> | null = null

async function exchange(): Promise<string | null> {
  try {
    // corpo JSON vazio: o refresh vai no cookie (a API recusa outro content-type)
    const { data } = await api.post<TokenReply>(
      '/auth/refresh',
      {},
      {
        skipAuth: true,
      },
    )
    useAuthStore.getState().setAccessToken(data.accessToken, data.expiresIn)
    return data.accessToken
  } catch (error) {
    if (isAxiosError(error) && error.response && error.response.status < 500) {
      useAuthStore.getState().clear()
      return null
    }
    throw error
  }
}

/**
 * Troca o refresh (cookie) por um access novo: `POST /auth/refresh`, uma vez
 * só para todos os pedidos que estiverem esperando (single-flight). `null`
 * sem sessão; falha de rede sobe.
 */
export function refreshAccessToken(): Promise<string | null> {
  refreshing ??= exchange().finally(() => {
    refreshing = null
  })
  return refreshing
}

/** Access válido em memória ou, sem ele, o da renovação (`null` sem sessão). */
export async function ensureAccessToken(): Promise<string | null> {
  const { accessToken, expiresAt } = useAuthStore.getState()
  if (accessToken && expiresAt && expiresAt - Date.now() > EXPIRY_MARGIN_MS) {
    return accessToken
  }
  return refreshAccessToken()
}

api.interceptors.request.use(async (config: RetriableConfig) => {
  // a repetição já leva o access novo
  if (config._renewed || isPublic(config)) return config
  const { accessToken, expiresAt } = useAuthStore.getState()
  if (!accessToken) return config
  const token =
    expiresAt && expiresAt - Date.now() < EXPIRY_MARGIN_MS
      ? await refreshAccessToken().catch(() => accessToken)
      : accessToken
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
  if (!config || isPublic(config)) throw error

  const code = errorCode(error)
  if (code === 'session_revoked') {
    useAuthStore.getState().clear()
    notifySessionEnded(code)
    throw error
  }
  if (typeof code !== 'string' || !RENEWABLE.has(code) || config._renewed) {
    throw error
  }
  const token = await refreshAccessToken()
  if (!token) {
    // só avisa quem já estava logado (sem access, era um visitante)
    if (config.headers.has('Authorization')) notifySessionEnded(code)
    throw error
  }
  config._renewed = true
  config.headers.set('Authorization', `Bearer ${token}`)
  return api.request(config)
})
