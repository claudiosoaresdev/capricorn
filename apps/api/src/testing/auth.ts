import type { AuthDeps } from '@capricorn/auth'

const DAY_MS = 24 * 60 * 60 * 1000

/** Cria uma sessão ativa para `userId` e devolve o token de acesso dela. */
export async function seedSession(
  deps: AuthDeps,
  input: {
    userId: string
    sessionId?: string
    deviceKind?: 'desktop' | 'mobile'
  },
): Promise<{ sessionId: string; accessToken: string }> {
  const now = deps.clock.now()
  const sessionId = input.sessionId ?? deps.ids.next()
  await deps.sessions.create({
    id: sessionId,
    userId: input.userId,
    deviceName: 'Mac',
    deviceKind: input.deviceKind ?? 'desktop',
    createdAt: now,
    lastUsedAt: now,
    absoluteExpiresAt: new Date(now.getTime() + 90 * DAY_MS),
    revokedAt: null,
    revokedReason: null,
  })
  return {
    sessionId,
    accessToken: deps.accessTokens.sign({ userId: input.userId, sessionId }),
  }
}

export function bearer(accessToken: string): { authorization: string } {
  return { authorization: `Bearer ${accessToken}` }
}

/** Cria um usuário (e-mail confirmado por padrão) direto no repositório e devolve o id. */
export async function seedUser(
  deps: AuthDeps,
  input: { email: string; verified?: boolean },
): Promise<string> {
  const now = deps.clock.now()
  const id = deps.ids.next()
  await deps.users.create({
    id,
    email: input.email,
    name: 'Ana',
    passwordHash: 'hashed:senha-muito-longa',
    emailVerifiedAt: input.verified === false ? null : now,
    passwordChangedAt: null,
    createdAt: now,
  })
  return id
}
