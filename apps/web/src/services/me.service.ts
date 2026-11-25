import { api } from '@/lib/api/client'
import type { Me } from '@/lib/api/types'

/** Quem está logado (`GET /me`). */
export async function getMe(): Promise<Me> {
  return (await api.get<Me>('/me')).data
}
