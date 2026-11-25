import axios, { type AxiosInstance, isAxiosError } from 'axios'

import { SESSION_ENDED_HEADER } from './session-ended'

type SessionEndedHandler = (code: string) => void

let sessionEndedHandler: SessionEndedHandler | null = null

/**
 * Chamado quando o BFF/rotas de sessão dizem que a sessão acabou (401 com
 * `x-session-ended`). Registrado por `SessionEndedListener` (providers).
 */
export function setSessionEndedHandler(handler: SessionEndedHandler | null) {
  sessionEndedHandler = handler
}

function watchSessionEnd(instance: AxiosInstance) {
  instance.interceptors.response.use(undefined, (error: unknown) => {
    if (isAxiosError(error) && error.response?.status === 401) {
      const code: unknown = error.response.headers[SESSION_ENDED_HEADER]
      if (typeof code === 'string' && code) sessionEndedHandler?.(code)
    }
    return Promise.reject(error)
  })
  return instance
}

/**
 * Cliente da API para o navegador: o BFF `/api/backend/*` (route handler)
 * põe o access token do cookie httpOnly e renova a sessão quando preciso.
 * Só hooks (`src/hooks`) usam este cliente; componentes nunca o chamam.
 */
export const api = watchSessionEnd(
  axios.create({
    baseURL: '/api/backend',
    headers: { Accept: 'application/json' },
  }),
)

/** Rotas de sessão do próprio app (`/api/session/*`: login, 2FA, sair…). */
export const sessionApi = watchSessionEnd(
  axios.create({
    baseURL: '/api/session',
    headers: { Accept: 'application/json' },
  }),
)
