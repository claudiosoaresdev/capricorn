import { api } from '@/lib/api/client'
import type { AgentDetail, Sector, Team } from '@/lib/api/types'

/** Equipes, squads, líder e mover agente: `/companies/:companyId/*`. */

const companyPath = (companyId: string, path: string) =>
  `/companies/${encodeURIComponent(companyId)}/${path}`

/** `POST …/squads`: `memberIds` pode ser vazio; `monthlyLimitUsd: null` usa o da empresa. */
export type NewSquadInput = {
  teamId: string
  name: string
  memberIds: string[]
  monthlyLimitUsd: number | null
}

/** `PUT …/squads/:id/leader`. */
export type SquadLeaderInput =
  { mode: 'auto' } | { mode: 'manual'; agentId: string }

/** Equipe nova (vazia) de um setor; 409 `team_exists` se o setor já tem. */
export async function createTeam(
  companyId: string,
  sector: Sector,
): Promise<Team> {
  return (await api.post<Team>(companyPath(companyId, 'teams'), { sector }))
    .data
}

/**
 * Squad novo numa equipe. Erros da API: 409 `squad_name_taken`, 422
 * `squad_other_team` / `limit_above_company`, 404 `not_found`.
 */
export async function createSquad(
  companyId: string,
  input: NewSquadInput,
): Promise<{ id: string }> {
  return (
    await api.post<{ id: string }>(companyPath(companyId, 'squads'), input)
  ).data
}

/** Líder automático ou escolhido; devolve a equipe do squad. */
export async function setSquadLeader(
  companyId: string,
  squadId: string,
  input: SquadLeaderInput,
): Promise<Team> {
  return (
    await api.put<Team>(
      companyPath(companyId, `squads/${encodeURIComponent(squadId)}/leader`),
      input,
    )
  ).data
}

/** Move o agente para outro squad da mesma equipe (`PATCH` da ficha). */
export async function moveAgent(
  companyId: string,
  agentId: string,
  squadId: string,
): Promise<AgentDetail> {
  return (
    await api.patch<AgentDetail>(
      companyPath(companyId, `agents/${encodeURIComponent(agentId)}`),
      { squadId },
    )
  ).data
}
