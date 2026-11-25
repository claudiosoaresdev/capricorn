import type { Role } from '@capricorn/authz'

export interface User {
  id: string
  email: string
  name: string
  passwordHash: string
  emailVerifiedAt: Date | null
  passwordChangedAt: Date | null
  createdAt: Date
}

export interface Company {
  id: string
  name: string
  createdAt: Date
}

export interface Membership {
  id: string
  userId: string
  companyId: string
  role: Role
  projectIds: string[]
}

export type SessionRevokedReason =
  | 'logout'
  | 'device_removed'
  | 'others_removed'
  | 'password_reset'
  | 'password_change'
  | 'refresh_reuse'

export interface Session {
  id: string
  userId: string
  deviceName: string
  deviceKind: 'desktop' | 'mobile'
  createdAt: Date
  lastUsedAt: Date
  absoluteExpiresAt: Date
  revokedAt: Date | null
  revokedReason: SessionRevokedReason | null
}

export interface RefreshToken {
  id: string
  sessionId: string
  tokenHash: string
  createdAt: Date
  expiresAt: Date
  usedAt: Date | null
  replacedById: string | null
}

export interface VerificationToken {
  id: string
  userId: string
  purpose: 'email_verification' | 'password_reset'
  tokenHash: string
  expiresAt: Date
  usedAt: Date | null
}

export interface PairingCode {
  id: string
  userId: string
  originSessionId: string
  codeHash: string
  expiresAt: Date
  usedAt: Date | null
  createdSessionId: string | null
}

export interface Invite {
  id: string
  companyId: string
  email: string
  role: 'admin' | 'member'
  projectIds: string[]
  tokenHash: string
  invitedById: string
  expiresAt: Date
  acceptedAt: Date | null
  revokedAt: Date | null
}

export interface TokenPair {
  accessToken: string
  refreshToken: string
  sessionId: string
  expiresIn: 900
}

export interface LoginCode {
  id: string
  userId: string
  codeHash: string
  expiresAt: Date
  attempts: number
  usedAt: Date | null
}

/** `enabledAt: null` = segredo criado no setup, mas ainda não confirmado com um código. */
export interface TwoFactor {
  userId: string
  secretEncrypted: string
  enabledAt: Date | null
  lastUsedStep: number | null
  createdAt: Date
}

export interface RecoveryCode {
  id: string
  userId: string
  codeHash: string
  usedAt: Date | null
}

export interface MfaChallenge {
  id: string
  userId: string
  tokenHash: string
  method: 'password' | 'email_code'
  expiresAt: Date
  attempts: number
  usedAt: Date | null
}

export interface MfaChallengeResult {
  mfaRequired: true
  challengeToken: string
  expiresIn: 300
}
