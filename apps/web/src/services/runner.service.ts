import { api } from '@/lib/api/client'
import type {
  MyRunner,
  RunnerRequestInput,
  RunnerRequestView,
} from '@/lib/api/types'

const base = (companyId: string) =>
  `/companies/${encodeURIComponent(companyId)}/runner`

/**
 * O runner ligado da própria pessoa, ou `null` sem nenhum ligado. Só Dono e
 * Admin (abrem pasta): para Membro a API responde 403 `forbidden`.
 */
export async function getMyRunner(companyId: string): Promise<MyRunner | null> {
  const { data } = await api.get<{ runner: MyRunner | null }>(base(companyId))
  return data.runner
}

/**
 * Pede ao runner ligado da pessoa (202 com o `id`); a resposta chega depois,
 * por `getRunnerRequest`. 409 `runner_offline` sem runner ligado.
 */
export async function createRunnerRequest(
  companyId: string,
  input: RunnerRequestInput,
): Promise<string> {
  const { data } = await api.post<{ id: string }>(
    `${base(companyId)}/requests`,
    input,
  )
  return data.id
}

/** Situação do pedido (`pending` depois do prazo vira `expired`). */
export async function getRunnerRequest(
  companyId: string,
  id: string,
): Promise<RunnerRequestView> {
  const { data } = await api.get<RunnerRequestView>(
    `${base(companyId)}/requests/${encodeURIComponent(id)}`,
  )
  return data
}
