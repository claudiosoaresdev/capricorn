'use client'

import { useCallback } from 'react'

import { useRouter } from '@/i18n/navigation'
import { INVITE_PATH, withNext } from '@/lib/session/paths'
import { useUiStore } from '@/stores/ui-store'

/**
 * Leva ao login e volta para `/invites` depois: o token fica no store de UI
 * (em memória), nunca na URL do `next`.
 */
export function useSignInToAccept(token: string) {
  const router = useRouter()
  const setPendingInviteToken = useUiStore(
    (state) => state.setPendingInviteToken,
  )
  return useCallback(() => {
    setPendingInviteToken(token)
    router.push(withNext('/sign-in', INVITE_PATH))
  }, [router, setPendingInviteToken, token])
}
