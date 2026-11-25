'use client'

import { useEffect, useState } from 'react'

import { useQueryState } from 'nuqs'

/**
 * Token de link de e-mail (`?token=`): lê e tira da URL (spec §7.9), sem nova
 * entrada no histórico. O valor lido continua disponível para o POST.
 * Se a query só aparecer depois do primeiro render (ex.: hidratação de página
 * estática), o token é adotado enquanto ainda não houver nenhum guardado.
 * Quem usa precisa de <Suspense> (lê a query no cliente).
 */
export function useUrlToken(): string | null {
  const [urlToken, setUrlToken] = useQueryState('token', {
    history: 'replace',
    scroll: false,
  })
  const [token, setToken] = useState(urlToken)

  // ajuste de estado durante o render (padrão do React para derivar de props)
  if (token === null && urlToken !== null) setToken(urlToken)

  useEffect(() => {
    if (urlToken !== null) void setUrlToken(null)
  }, [urlToken, setUrlToken])

  return token ?? urlToken
}
