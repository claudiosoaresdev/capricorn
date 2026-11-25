import type { QueryClient } from '@tanstack/react-query'

import { sessionQueryKey } from './use-session'

/**
 * Esquece os dados da conta no cache: a sessão vira `null` (quem a observa
 * não busca de novo) e as demais consultas são apagadas.
 */
export function forgetSessionData(queryClient: QueryClient) {
  queryClient.setQueryData(sessionQueryKey, null)
  queryClient.removeQueries({
    predicate: (query) => query.queryKey[0] !== sessionQueryKey[0],
  })
}
