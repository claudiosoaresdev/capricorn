'use client'

import { useMutation, useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import type { Pairing, PairingStatus } from '@/lib/api/types'

/** O computador consulta o pareamento a cada 2 s (spec §7.4). */
export const PAIRING_POLL_MS = 2000

/** Gera o código do QR (`POST /auth/pairing`): 2 min, uso único. */
export function useStartPairing() {
  return useMutation({
    mutationFn: async () => (await api.post<Pairing>('/auth/pairing')).data,
    // o código entra na conta sem senha: não fica no cache
    gcTime: 0,
  })
}

/**
 * Situação do pareamento (`GET /auth/pairing/:id`), consultada a cada 2 s
 * enquanto `active` (janela aberta e código no prazo) e a API não disse
 * `paired` nem `expired`.
 */
export function usePairingStatus(pairingId: string | null, active: boolean) {
  return useQuery({
    queryKey: ['pairing', pairingId],
    queryFn: async () =>
      (
        await api.get<PairingStatus>(
          `/auth/pairing/${encodeURIComponent(pairingId ?? '')}`,
        )
      ).data,
    enabled: pairingId !== null && active,
    // só para quando a API dá a resposta final: sem dados (falha de rede)
    // continua tentando
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status === 'paired' || status === 'expired'
        ? false
        : PAIRING_POLL_MS
    },
    refetchIntervalInBackground: true,
    staleTime: 0,
    gcTime: 0,
  })
}
