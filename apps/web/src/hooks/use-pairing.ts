'use client'

import { useMutation, useQuery } from '@tanstack/react-query'

import { getPairingStatus, startPairing } from '@/services/sessions.service'

/** O computador consulta o pareamento a cada 2 s (spec §7.4). */
export const PAIRING_POLL_MS = 2000

/** Gera o código do QR (`POST /auth/pairing`): 2 min, uso único. */
export function useStartPairing() {
  return useMutation({
    mutationFn: () => startPairing(),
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
    queryFn: () => getPairingStatus(pairingId ?? ''),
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
