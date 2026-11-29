import {
  type AgentBrief,
  type AgentHiring,
  type AgentPlanning,
  type AgentRole,
  defaultModelFor,
  EMPTY_PROFILE,
  isModelAllowed,
} from '@capricorn/agents'
import type { AgentDetailRecord } from '@capricorn/database'

import type { TeamView } from '../use-cases/team-view.js'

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
 * O que o resumo leva além da ficha. `squadLeaderName`: o líder efetivo do squad do agente
 * (`squadLeaderNameOf`), `null` sem squad ou sem líder. `hiring` só para quem pode contratar e
 * `planning` só no chat da Capri: execuções de tarefa (`task.assign`) não levam nenhum dos dois
 * (o runner descarta a contratação e o plano fora do chat).
 */
export interface BriefExtras {
  readonly squadLeaderName?: string | null
  readonly hiring?: AgentHiring
  readonly planning?: AgentPlanning
}

/**
 * Resumo do agente que vai no `chat.message` e no `task.assign` (spec 6.6/6.7): ficha gravada +
 * função. Modelo acima do rank atual (o rank caiu depois) ou sem modelo cai em
 * `defaultModelFor(rank)`; sem perfil, o vazio. `role` `null` (a função sumiu): mantém o id e o
 * setor gravados com um título genérico, para o chat continuar funcionando.
 */
export function buildBrief(
  detail: AgentDetailRecord,
  role: BriefRole | null,
  extras: BriefExtras = {},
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
    squadLeaderName: extras.squadLeaderName ?? null,
    profile: detail.memoryProfile ?? EMPTY_PROFILE,
    ...(extras.hiring && { hiring: extras.hiring }),
    ...(extras.planning && { planning: extras.planning }),
  }
}

/** Nome do líder efetivo do squad (das `TeamView`s da empresa); `null` sem squad ou sem líder. */
export function squadLeaderNameOf(
  teams: readonly TeamView[],
  squadId: string | null,
): string | null {
  for (const team of teams) {
    const squad = team.squads.find((s) => s.id === squadId)
    if (squad) return squad.leader?.name ?? null
  }
  return null
}

/** Os squads da empresa com setor e líder efetivo: o bloco "Planos" da Capri. */
export function planningOf(teams: readonly TeamView[]): AgentPlanning {
  return {
    squads: teams.flatMap((team) =>
      team.squads.map((squad) => ({
        id: squad.id,
        name: squad.name,
        sector: team.sector,
        leaderName: squad.leader?.name ?? null,
      })),
    ),
  }
}
