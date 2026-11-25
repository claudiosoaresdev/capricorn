import type { AuthDeps } from '@capricorn/auth'

const DAY_MS = 24 * 60 * 60 * 1000

/** Cria uma sessão ativa para `userId` e devolve o token de acesso dela. */
export async function seedSession(
  deps: AuthDeps,
  input: { userId: string; sessionId?: string },
): Promise<{ sessionId: string; accessToken: string }> {
  const now = deps.clock.now()
  const sessionId = input.sessionId ?? deps.ids.next()
  await deps.sessions.create({
    id: sessionId,
    userId: input.userId,
    deviceName: 'Mac',
    deviceKind: 'desktop',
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
