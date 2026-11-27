import { api } from '@/lib/api/client'
import type { MyRunner } from '@/lib/api/types'

/**
 * O runner ligado da própria pessoa, ou `null` sem nenhum ligado. Só Dono e
 * Admin (abrem pasta): para Membro a API responde 403 `forbidden`.
 */
export async function getMyRunner(companyId: string): Promise<MyRunner | null> {
  const { data } = await api.get<{ runner: MyRunner | null }>(
    `/companies/${encodeURIComponent(companyId)}/runner`,
  )
  return data.runner
}
