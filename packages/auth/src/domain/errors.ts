export type AuthErrorCode =
  | 'invalid_credentials'
  | 'invalid_token'
  | 'session_expired'
  | 'session_revoked'
  | 'refresh_reuse'
  | 'weak_password'
  | 'password_too_long'
  | 'email_not_verified'
  | 'forbidden'
  | 'not_found'
  | 'last_owner'
  | 'invite_email_mismatch'
  | 'already_member'
  | 'invalid_code'

export class AuthError extends Error {
  readonly code: AuthErrorCode

  constructor(code: AuthErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'AuthError'
    this.code = code
  }
}
