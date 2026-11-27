import { api } from '@/lib/api/client'
import type { SpendingView } from '@/lib/api/types'

/** Limites do mês: `/companies/:companyId/spending` e os limites da empresa e dos squads. */

const companyPath = (companyId: string) =>
  `/companies/${encodeURIComponent(companyId)}`

/** Gasto e limites do mês (no fuso da empresa); qualquer pessoa da empresa lê. */
export async function getSpending(companyId: string): Promise<SpendingView> {
  return (await api.get<SpendingView>(`${companyPath(companyId)}/spending`))
    .data
}

export type SpendingLimitInput = {
  /** `null` = o limite da empresa. */
  squadId: string | null
  /** De 0,01 a 1.000.000, até 2 casas; `null` tira o limite. */
  amountUsd: number | null
}

/**
 * Muda (ou tira) um limite e devolve a visão nova. Erros da API: 403
 * `forbidden` (só Dono ou Admin), 422 `limit_above_company` (squad acima da empresa).
 */
export async function setSpendingLimit(
  companyId: string,
  { squadId, amountUsd }: SpendingLimitInput,
): Promise<SpendingView> {
  const scope = squadId === null ? '' : `/squads/${encodeURIComponent(squadId)}`
  return (
    await api.put<SpendingView>(
      `${companyPath(companyId)}${scope}/spending/limit`,
      { amountUsd },
    )
  ).data
}
