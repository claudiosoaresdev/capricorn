'use client'

import { useQuery } from '@tanstack/react-query'

import { previewInvite } from '@/services/invites.service'

/** Id opaco por token: o token não vai para a chave (nem para o devtools). */
const opaqueIds = new Map<string, string>()
function opaqueId(token: string): string {
  let id = opaqueIds.get(token)
  if (!id) {
    id = String(opaqueIds.size + 1)
    opaqueIds.set(token, id)
  }
  return id
}

/**
 * Prévia do convite (`POST /invites/preview` com o token no corpo, rota pública da API):
 * empresa, quem convidou, papel e e-mail, antes de aceitar. Não consome o
 * convite. Some do cache assim que a tela sai (gcTime 0).
 */
export function useInvitePreview(token: string | null) {
  return useQuery({
    queryKey: ['invite-preview', token ? opaqueId(token) : null],
    queryFn: () => previewInvite(token ?? ''),
    enabled: token !== null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  })
}
