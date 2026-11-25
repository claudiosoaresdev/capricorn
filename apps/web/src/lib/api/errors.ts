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

/** Extrai o código de erro de qualquer falha de requisição. */
export function errorCodeOf(error: unknown): ErrorCode {
  if (!isAxiosError(error)) return 'unknown'
  if (!error.response) return 'network'

  const data: unknown = error.response.data
  const code =
    typeof data === 'object' && data !== null && 'code' in data
      ? data.code
      : undefined
  if (isApiErrorCode(code)) return code

  if (error.response.status === 429) return 'rate_limited'
  return 'unknown'
}

export function errorMessageKey(error: unknown): ErrorMessageKey {
  return `errors.${errorCodeOf(error)}`
}
