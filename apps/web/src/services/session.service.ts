import { ensureAccessToken } from '@/lib/api/client'
import type { Me } from '@/lib/api/types'

import { getMe } from './me.service'

/**
 * Quem está logado: usa o access em memória ou renova pelo cookie httpOnly da
 * API (`POST /auth/refresh`) e busca o `/me`. `null` sem sessão.
 */
export async function getCurrentUser(): Promise<Me | null> {
  return (await ensureAccessToken()) ? getMe() : null
}
