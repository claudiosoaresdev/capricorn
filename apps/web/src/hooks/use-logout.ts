'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { signOut } from '@/services/auth.service'
import { useAuthStore } from '@/stores/auth-store'
import { useCompanyStore } from '@/stores/company-store'
import { useUiStore } from '@/stores/ui-store'

import { forgetSessionData } from './session-cache'

/**
 * Esquece o que a conta deixou fora do cache: access token, convite, e-mail
 * e desafio em memória e a empresa guardada (localStorage).
 */
export function forgetAccountState() {
  useAuthStore.getState().clear()
  useUiStore.setState({
    pendingEmail: null,
    pendingInviteToken: null,
    twoFactorChallenge: null,
  })
  useCompanyStore.setState({ lastCompanyId: null })
  useCompanyStore.persist.clearStorage()
}

/**
 * Sair (`POST /auth/logout`): a API revoga a sessão e apaga o cookie do
 * refresh. O access, o cache da conta e o estado local são esquecidos mesmo
 * se a chamada falhar — a próxima pessoa no aparelho começa do zero.
 */
export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => signOut(),
    onSettled: () => {
      forgetSessionData(queryClient)
      forgetAccountState()
    },
  })
}
