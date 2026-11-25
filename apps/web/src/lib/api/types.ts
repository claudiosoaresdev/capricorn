export type CompanyRole = 'owner' | 'admin' | 'member'

/** Uma empresa de `/me`: o vínculo de quem está logado. */
export type CompanyMembership = {
  companyId: string
  name: string
  role: CompanyRole
  projectIds: string[]
}

/** `GET /me` (apps/api). */
export type Me = {
  user: { id: string; name: string; email: string; emailVerified: boolean }
  companies: CompanyMembership[]
  /** Duas etapas: ligadas e quantos códigos de recuperação restam. */
  twoFactor: { enabled: boolean; recoveryCodesLeft: number }
}

/** Resposta de `POST /api/session/login`. */
export type LoginResult =
  { ok: true } | { mfaRequired: true; expiresIn: number }

/** Uma linha de `GET /auth/sessions`. */
export type DeviceSession = {
  id: string
  deviceName: string
  deviceKind: 'desktop' | 'mobile'
  lastUsedAt: string
  current: boolean
}

/** `POST /auth/pairing` (201). */
export type Pairing = { pairingId: string; code: string; expiresAt: string }

/** `GET /auth/pairing/:id`. */
export type PairingStatus = {
  status: 'pending' | 'paired' | 'expired'
  deviceName?: string
}

/** `POST /auth/2fa/setup`: o único lugar em que o segredo aparece. */
export type TwoFactorSetup = { otpauthUri: string; secret: string }

/** `POST /auth/2fa/enable` e `/auth/2fa/recovery-codes`. */
export type RecoveryCodes = { recoveryCodes: string[] }

/** `POST /invites/preview` com `{ token }` (público): o convite antes de aceitar. */
export type InvitePreview = {
  companyName: string
  inviterName: string
  role: 'admin' | 'member'
  email: string
}

/** `POST /companies` (201). */
export type CreatedCompany = { companyId: string; membershipId: string }

/** Uma linha de `GET /companies/:companyId/memberships`. */
export type Member = {
  membershipId: string
  name: string
  email: string
  role: CompanyRole
  projectIds: string[]
  isYou: boolean
}

/** Uma linha de `GET /companies/:companyId/invites` (só os pendentes). */
export type PendingInvite = {
  inviteId: string
  email: string
  role: 'admin' | 'member'
  projectIds: string[]
  expiresAt: string
}
