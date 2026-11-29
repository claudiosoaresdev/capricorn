import { api } from '@/lib/api/client'
import type {
  AgentDetail,
  AgentEventItem,
  AgentHistoryItem,
  HiredAgent,
  HireDraw,
  HireInput,
  HireRole,
  NewRoleInput,
  TeamsResponse,
  UpdateAgentInput,
} from '@/lib/api/types'

/** Funções, sorteio, equipes e contratação: `/companies/:companyId/*`. */

const companyPath = (companyId: string, path: string) =>
  `/companies/${encodeURIComponent(companyId)}/${path}`

/** Catálogo (sem a Diretoria) e depois as funções da empresa. */
export async function listRoles(companyId: string): Promise<HireRole[]> {
  return (await api.get<{ roles: HireRole[] }>(companyPath(companyId, 'roles')))
    .data.roles
}

/** Função própria da empresa (Dono/Admin). */
export async function createRole(
  companyId: string,
  input: NewRoleInput,
): Promise<HireRole> {
  return (
    await api.post<{ role: HireRole }>(companyPath(companyId, 'roles'), input)
  ).data.role
}

/** Sorteia nome, rosto e personalidade; nada é gravado. */
export async function drawHire(
  companyId: string,
  roleId: string,
): Promise<HireDraw> {
  return (
    await api.post<HireDraw>(companyPath(companyId, 'hires/draw'), { roleId })
  ).data
}

/** A Capri e equipe → squad → agente, do mais antigo ao mais novo. */
export async function listTeams(companyId: string): Promise<TeamsResponse> {
  return (await api.get<TeamsResponse>(companyPath(companyId, 'teams'))).data
}

/** Contrata (sempre Recruta); 409 `name_taken` / `squad_name_taken` vêm da API. */
export async function hireAgent(
  companyId: string,
  input: HireInput,
): Promise<HiredAgent> {
  return (
    await api.post<{ agent: HiredAgent }>(
      companyPath(companyId, 'agents'),
      input,
    )
  ).data.agent
}

const agentPath = (companyId: string, agentId: string, rest = '') =>
  companyPath(companyId, `agents/${encodeURIComponent(agentId)}${rest}`)

/** A ficha do agente (qualquer pessoa da empresa). */
export async function getAgent(
  companyId: string,
  agentId: string,
): Promise<AgentDetail> {
  return (await api.get<AgentDetail>(agentPath(companyId, agentId))).data
}

/**
 * Renomear, personalidade e modelos (Dono/Admin). Erros da API: 403
 * `forbidden`, 409 `name_taken`, 422 `name_fixed` / `model_above_rank`.
 */
export async function updateAgent(
  companyId: string,
  agentId: string,
  input: UpdateAgentInput,
): Promise<AgentDetail> {
  return (await api.patch<AgentDetail>(agentPath(companyId, agentId), input))
    .data
}

/** Conversas do agente que a pessoa pode ver, da mais nova à mais antiga. */
export async function listAgentHistory(
  companyId: string,
  agentId: string,
): Promise<AgentHistoryItem[]> {
  return (
    await api.get<{ items: AgentHistoryItem[] }>(
      agentPath(companyId, agentId, '/history'),
    )
  ).data.items
}

/** Eventos da ficha (contratado, renomeado…), do mais novo ao mais antigo. */
export async function listAgentEvents(
  companyId: string,
  agentId: string,
): Promise<AgentEventItem[]> {
  return (
    await api.get<{ items: AgentEventItem[] }>(
      agentPath(companyId, agentId, '/events'),
    )
  ).data.items
}
