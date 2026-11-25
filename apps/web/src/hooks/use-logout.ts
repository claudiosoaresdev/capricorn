'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'

import { sessionApi } from '@/lib/api/client'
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
 * Sair (`POST /api/session/logout`): a rota encerra a sessão na API e limpa
 * os cookies; aqui o cache da conta e o estado local (stores) são esquecidos
 * mesmo se a chamada falhar — a próxima pessoa no aparelho começa do zero.
 */
export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      await sessionApi.post('/logout')
    },
    onSettled: () => {
      forgetSessionData(queryClient)
      forgetAccountState()
    },
  })
}
