import type { LoginReply } from '@/lib/api/types'
import { useAuthStore } from '@/stores/auth-store'
import { useUiStore } from '@/stores/ui-store'

/** Como o login terminou: sessão aberta ou falta a segunda etapa. */
export type SignInOutcome = 'signed-in' | 'mfa-required'

/**
 * Guarda o resultado do login: o access token em memória (o refresh já veio
 * no cookie httpOnly da API) ou o desafio das duas etapas.
 */
export function applySignIn(reply: LoginReply): SignInOutcome {
  if ('mfaRequired' in reply) {
    useUiStore.getState().setTwoFactorChallenge(reply.challengeToken)
    return 'mfa-required'
  }
  useUiStore.getState().setTwoFactorChallenge(null)
  useAuthStore.getState().setAccessToken(reply.accessToken, reply.expiresIn)
  return 'signed-in'
}
