'use client'

import { signOut } from 'next-auth/react'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { resetAccessToken } from '@/lib/api/access-token'
import { api } from '@/lib/api/client'
import { useCompanyStore } from '@/stores/company-store'
import { useUiStore } from '@/stores/ui-store'

import { forgetSessionData } from './session-cache'

/**
 * Esquece o que a conta deixou fora do cache: convite e e-mail em memória e
 * a empresa guardada (localStorage).
 */
function forgetAccountState() {
  useUiStore.setState({ pendingEmail: null, pendingInviteToken: null })
  useCompanyStore.setState({ lastCompanyId: null })
  useCompanyStore.persist.clearStorage()
}

/**
 * Sair: encerra a sessão na API (`POST /auth/logout`, melhor esforço) e a do
 * next-auth (apaga o cookie), sempre. O cache da conta e o estado local
 * (stores) são esquecidos mesmo se algo falhar — a próxima pessoa no
 * aparelho começa do zero.
 */
export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      try {
        await api.post('/auth/logout')
      } finally {
        resetAccessToken()
        await signOut({ redirect: false })
      }
    },
    onSettled: () => {
      forgetSessionData(queryClient)
      forgetAccountState()
    },
  })
}
