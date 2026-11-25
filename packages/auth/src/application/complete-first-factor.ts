import type {
  MfaChallengeResult,
  Session,
  TokenPair,
  User,
} from '../domain/entities.ts'
import {
  addDays,
  addSeconds,
  MFA_CHALLENGE_TTL_SECONDS,
  SESSION_ABSOLUTE_TTL_DAYS,
} from '../domain/policies.ts'
import { issueTokenPair } from './issue-token-pair.ts'
import type { AuthDeps } from './ports/auth-deps.port.ts'

/**
 * Fecha a primeira etapa (senha ou código por e-mail). Com duas etapas ligadas, abre um desafio de 5 min
 * (só o hash do token fica guardado) e ainda não cria sessão; sem elas (ou só pendentes), cria a sessão
 * desktop e devolve o par de tokens.
 */
export async function completeFirstFactor(
  deps: AuthDeps,
  user: User,
  method: 'password' | 'email_code',
  deviceName: string,
  now: Date,
): Promise<TokenPair | MfaChallengeResult> {
  const twoFactor = await deps.twoFactors.findByUser(user.id)
  if (twoFactor?.enabledAt) {
    const challengeToken = deps.secureTokens.generate()
    await deps.mfaChallenges.create({
      id: deps.ids.next(),
      userId: user.id,
      tokenHash: deps.digest.digest(challengeToken),
      method,
      expiresAt: addSeconds(now, MFA_CHALLENGE_TTL_SECONDS),
      attempts: 0,
      usedAt: null,
    })
    return {
      mfaRequired: true,
      challengeToken,
      expiresIn: MFA_CHALLENGE_TTL_SECONDS,
    }
  }

  return startDesktopSession(deps, user.id, deviceName, now)
}

/** Cria a sessão desktop (teto de 90 d) e devolve o primeiro par de tokens dela. */
export async function startDesktopSession(
  deps: AuthDeps,
  userId: string,
  deviceName: string,
  now: Date,
): Promise<TokenPair> {
  const session: Session = {
    id: deps.ids.next(),
    userId,
    deviceName,
    deviceKind: 'desktop',
    createdAt: now,
    lastUsedAt: now,
    absoluteExpiresAt: addDays(now, SESSION_ABSOLUTE_TTL_DAYS),
    revokedAt: null,
    revokedReason: null,
  }
  await deps.sessions.create(session)
  return issueTokenPair(deps, session, now)
}
