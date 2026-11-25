'use client'

import { useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import type { InvitePreview } from '@/lib/api/types'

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
 * Prévia do convite (`GET /invites/preview?token=`, rota pública do BFF):
 * empresa, quem convidou, papel e e-mail, antes de aceitar. Não consome o
 * convite. Some do cache assim que a tela sai (gcTime 0).
 */
export function useInvitePreview(token: string | null) {
  return useQuery({
    queryKey: ['invite-preview', token ? opaqueId(token) : null],
    queryFn: async () =>
      (
        await api.get<InvitePreview>('/invites/preview', {
          params: { token },
        })
      ).data,
    enabled: token !== null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  })
}
