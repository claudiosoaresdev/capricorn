import { isAxiosError } from 'axios'

/** Códigos `{ code }` que a API devolve nos erros (apps/api). */
export const apiErrorCodes = [
  'invalid_credentials',
  'invalid_token',
  'invalid_code',
  'session_expired',
  'session_revoked',
  'refresh_reuse',
  'weak_password',
  'password_too_long',
  'email_not_verified',
  'forbidden',
  'not_found',
  'last_owner',
  'invite_email_mismatch',
  'already_member',
  'invalid_request',
  'rate_limited',
  'project_without_runner',
  'squad_required',
  'name_taken',
  'squad_name_taken',
  'model_above_rank',
  'name_fixed',
  'approval_already_decided',
  'approval_expired',
  'approval_undo_closed',
  'limit_above_company',
  'spending_limit_reached',
  'runner_offline',
  'project_exists',
  'folder_not_found',
  'exception_already_revoked',
  'exception_exists',
  'team_exists',
  'role_cannot_lead',
  'squad_other_team',
  'not_squad_member',
  'plan_not_awaiting_start',
  'plan_finished',
  'task_not_paused',
  'task_not_failed',
  'agent_gone',
] as const

export type ApiErrorCode = (typeof apiErrorCodes)[number]

/** Código usado na UI: os da API + falhas do lado do cliente. */
export type ErrorCode = ApiErrorCode | 'network' | 'unknown'

/** Chave de tradução no namespace `common` (ex.: `t(errorMessageKey(e))`). */
export type ErrorMessageKey = `errors.${ErrorCode}`

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return (
    typeof value === 'string' &&
    (apiErrorCodes as readonly string[]).includes(value)
  )
}

/**
 * Falha detectada no próprio navegador com um código da API (ex.: duas
 * etapas sem o desafio em memória → `invalid_token`).
 */
export class SignInError extends Error {
  readonly code: string
  /** Segundos do `Retry-After` de um 429, ou `null`. */
  readonly retryAfter: number | null

  constructor(code: string, retryAfter: number | null = null) {
    super(`Login recusado: ${code}`)
    this.name = 'SignInError'
    this.code = code
    this.retryAfter = retryAfter
  }
}

/** Extrai o código de erro de qualquer falha de requisição. */
export function errorCodeOf(error: unknown): ErrorCode {
  if (error instanceof SignInError) {
    if (isApiErrorCode(error.code)) return error.code
    return error.code === 'network' ? 'network' : 'unknown'
  }
  if (!isAxiosError(error)) return 'unknown'
  if (!error.response) return 'network'

  const data: unknown = error.response.data
  const code =
    typeof data === 'object' && data !== null && 'code' in data
      ? data.code
      : undefined
  if (isApiErrorCode(code)) return code

  if (error.response.status === 429) return 'rate_limited'
  // proxy na frente da API sem resposta dela
  if ([502, 503, 504].includes(error.response.status)) return 'network'
  return 'unknown'
}

/** Segundos do `Retry-After` de um 429, ou `null`. */
export function retryAfterSeconds(error: unknown): number | null {
  if (error instanceof SignInError) return error.retryAfter
  if (!isAxiosError(error) || !error.response) return null
  const value: unknown = error.response.headers['retry-after']
  const seconds = typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null
}

/**
 * A mensagem que a API mandou junto do código (em pt-BR), para os erros que
 * levam um detalhe do caso (ex.: o squad que parou no 402); `undefined` sem ela.
 */
export function apiErrorMessage(error: unknown): string | undefined {
  if (!isAxiosError(error)) return undefined
  const data: unknown = error.response?.data
  const message =
    typeof data === 'object' && data !== null && 'message' in data
      ? data.message
      : undefined
  return typeof message === 'string' && message !== '' ? message : undefined
}

export function errorMessageKey(error: unknown): ErrorMessageKey {
  return `errors.${errorCodeOf(error)}`
}

/**
 * 422 da API apontando o campo `token` (formato inválido = link que não
 * serve): as telas com token o tratam como link expirado.
 */
export function isTokenIssue(error: unknown): boolean {
  if (!isAxiosError(error) || error.response?.status !== 422) return false
  const data: unknown = error.response.data
  if (typeof data !== 'object' || data === null || !('issues' in data)) {
    return false
  }
  const { issues } = data
  return (
    Array.isArray(issues) &&
    issues.some(
      (issue: unknown) =>
        typeof issue === 'object' &&
        issue !== null &&
        'path' in issue &&
        issue.path === 'token',
    )
  )
}
