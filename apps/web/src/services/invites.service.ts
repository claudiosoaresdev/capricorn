import { api } from '@/lib/api/client'
import type { AccessTokenReply, InvitePreview } from '@/lib/api/types'

/** Convite antes e na hora de aceitar: `/invites/*`. */

export async function previewInvite(token: string): Promise<InvitePreview> {
  return (await api.post<InvitePreview>('/invites/preview', { token })).data
}

/** Com sessão: entra na empresa com a conta atual (Bearer). */
export async function acceptInvite(token: string): Promise<void> {
  await api.post('/invites/accept', { token })
}

/** Sem conta: cria a conta já confirmada e devolve a sessão. */
export async function acceptInviteWithNewAccount(input: {
  token: string
  name: string
  password: string
  deviceName: string
}): Promise<{ membershipId: string; tokens: AccessTokenReply }> {
  return (
    await api.post<{ membershipId: string; tokens: AccessTokenReply }>(
      '/invites/accept',
      input,
    )
  ).data
}
