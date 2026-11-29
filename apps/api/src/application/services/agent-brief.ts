import {
  type AgentBrief,
  type AgentHiring,
  type AgentRole,
  defaultModelFor,
  EMPTY_PROFILE,
  isModelAllowed,
} from '@capricorn/agents'
import type { AgentDetailRecord } from '@capricorn/database'

/** O que o resumo usa da função do agente (do catálogo ou própria da empresa). */
export type BriefRole = Pick<
  AgentRole,
  'id' | 'title' | 'sector' | 'responsibilities'
>

/** Título quando a função do agente não existe mais. */
export const ROLE_FALLBACK_TITLE = 'Agente'

/** O modelo gravado, se o rank ainda permite; senão (ou sem nenhum), o mais forte do rank. */
function modelFor(
  stored: string | null,
  rank: AgentDetailRecord['rank'],
): string {
  return stored !== null && isModelAllowed(stored, rank)
    ? stored
    : defaultModelFor(rank)
}

/**
 * Resumo do agente que vai no `chat.message` (spec 6.6/6.7): ficha gravada + função. Modelo
 * acima do rank atual (o rank caiu depois) ou sem modelo cai em `defaultModelFor(rank)`; sem
 * perfil, o vazio. `role` `null` (a função sumiu): mantém o id e o setor gravados com um
 * título genérico, para o chat continuar funcionando. `hiring` só para quem pode contratar.
 */
export function buildBrief(
  detail: AgentDetailRecord,
  role: BriefRole | null,
  hiring?: AgentHiring,
): AgentBrief {
  return {
    agentId: detail.id,
    name: detail.name,
    roleId: role?.id ?? detail.roleId ?? 'none',
    roleTitle: role?.title ?? ROLE_FALLBACK_TITLE,
    sector: role?.sector ?? detail.sector ?? detail.teamSector ?? 'board',
    responsibilities: role?.responsibilities ?? [],
    personality: detail.personality,
    rank: detail.rank,
    modelId: modelFor(detail.modelId, detail.rank),
    workModelId: modelFor(detail.workModelId, detail.rank),
    squadName: detail.squadName,
    // o líder efetivo entra com o despacho de planos (marco 5, Task 12)
    squadLeaderName: null,
    profile: detail.memoryProfile ?? EMPTY_PROFILE,
    ...(hiring && { hiring }),
  }
}
