import { AuthError } from './errors.ts'

export const ACCESS_TOKEN_TTL_SECONDS = 900
export const REFRESH_IDLE_TTL_DAYS = 30
export const SESSION_ABSOLUTE_TTL_DAYS = 90
export const REFRESH_GRACE_SECONDS = 30
export const EMAIL_VERIFICATION_TTL_HOURS = 24
export const PASSWORD_RESET_TTL_HOURS = 1
export const INVITE_TTL_DAYS = 7
export const PAIRING_TTL_SECONDS = 120
export const PASSWORD_MIN_CHARS = 12
export const PASSWORD_MAX_BYTES = 72
export const BCRYPT_COST = 12
export const SECURE_TOKEN_BYTES = 32
export const JWT_ISSUER = 'capricorn-api'
export const JWT_AUDIENCE = 'capricorn-clients'
export const LOGIN_CODE_LENGTH = 6
export const LOGIN_CODE_TTL_MINUTES = 10
export const LOGIN_CODE_MAX_ATTEMPTS = 5
export const MFA_CHALLENGE_TTL_SECONDS = 300
export const MFA_CHALLENGE_MAX_ATTEMPTS = 5
export const TOTP_ISSUER = 'Capricorn'
export const RECOVERY_CODES_COUNT = 10
export const DEVICE_NAME_MAX_CHARS = 40

const utf8 = new TextEncoder()

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

export function validatePassword(plain: string): void {
  if ([...plain].length < PASSWORD_MIN_CHARS) {
    throw new AuthError(
      'weak_password',
      `A senha precisa ter ao menos ${PASSWORD_MIN_CHARS} caracteres.`,
    )
  }
  if (utf8.encode(plain).length > PASSWORD_MAX_BYTES) {
    throw new AuthError(
      'password_too_long',
      `A senha pode ter no máximo ${PASSWORD_MAX_BYTES} bytes.`,
    )
  }
}

const MS_PER_SECOND = 1000
const MS_PER_MINUTE = 60 * MS_PER_SECOND
const MS_PER_HOUR = 60 * MS_PER_MINUTE
const MS_PER_DAY = 24 * MS_PER_HOUR

export function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * MS_PER_SECOND)
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * MS_PER_MINUTE)
}

export function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * MS_PER_HOUR)
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY)
}

export function isExpired(expiresAt: Date, now: Date): boolean {
  return now.getTime() >= expiresAt.getTime()
}
