import { api } from '@/lib/api/client'
import type {
  HiredAgent,
  HireDraw,
  HireInput,
  HireRole,
  NewRoleInput,
  Team,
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

/** Equipe → squad → agente, do mais antigo ao mais novo. */
export async function listTeams(companyId: string): Promise<Team[]> {
  return (await api.get<{ teams: Team[] }>(companyPath(companyId, 'teams')))
    .data.teams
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
