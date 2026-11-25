/** `GET /me` (apps/api). */
export type Me = {
  user: { id: string; name: string; email: string; emailVerified: boolean }
  companies: {
    companyId: string
    name: string
    role: 'owner' | 'admin' | 'member'
    projectIds: string[]
  }[]
}

/** Resposta de `POST /api/session/login`. */
export type LoginResult =
  { ok: true } | { mfaRequired: true; expiresIn: number }
