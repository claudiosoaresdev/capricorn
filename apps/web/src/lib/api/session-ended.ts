type SessionEndedHandler = (code: string) => void

let handler: SessionEndedHandler | null = null

/**
 * Chamado quando a sessão acabou: renovação recusada pela API
 * (`POST /auth/refresh`) ou 401 `session_revoked`. Registrado por
 * `SessionEndedListener` (providers).
 */
export function setSessionEndedHandler(next: SessionEndedHandler | null) {
  handler = next
}

export function notifySessionEnded(code: string) {
  handler?.(code)
}
