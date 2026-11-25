'use client'

import { useEffect, useState } from 'react'

import { useQueryState } from 'nuqs'

/**
 * Token de link de e-mail (`?token=`): lê uma vez e tira da URL (spec §7.9),
 * sem nova entrada no histórico. O valor lido continua disponível para o POST.
 * Quem usa precisa de <Suspense> (lê a query no cliente).
 */
export function useUrlToken(): string | null {
  const [urlToken, setUrlToken] = useQueryState('token', {
    history: 'replace',
    scroll: false,
  })
  const [token] = useState(urlToken)

  useEffect(() => {
    if (urlToken !== null) void setUrlToken(null)
  }, [urlToken, setUrlToken])

  return token
}
