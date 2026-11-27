import { type AgentRole, ROLE_CATALOG } from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import type { AgentRoleRecord, AgentRoleRepository } from '@capricorn/database'

/** Função como a tela vê: do catálogo (código) ou própria da empresa (banco). */
export type RoleView = AgentRole & { origin: 'catalog' | 'company' }

export const HIRE_FORBIDDEN_MESSAGE = 'Só Dono e Admin contratam agentes.'

export const NAME_TAKEN_MESSAGE = 'Já existe um agente ativo com esse nome.'

/** Nome reservado: a Capri tem nome fixo e é única na empresa. */
export const RESERVED_NAME_KEYS: ReadonlySet<string> = new Set(['capri'])

/** Sem pontas e com um espaço só entre as palavras, igual ao que o `nameKey` compara. */
export const tidyName = (name: string) => name.trim().replace(/\s+/g, ' ')

/** Contratar, sortear e criar função são de Dono e Admin (`hire Agent`). */
export function assertCanHire(ability: PersonAbility): void {
  if (!ability.can('hire', 'Agent')) {
    throw new AuthError('forbidden', HIRE_FORBIDDEN_MESSAGE)
  }
}

/** As do catálogo que dá para contratar (a Diretoria fica de fora). */
export const catalogRoleViews = (): RoleView[] =>
  ROLE_CATALOG.filter((role) => role.hireable).map((role) => ({
    ...role,
    origin: 'catalog',
  }))

export const companyRoleView = (record: AgentRoleRecord): RoleView => ({
  id: record.id,
  sector: record.sector,
  title: record.title,
  summary: record.summary,
  responsibilities: record.responsibilities,
  tools: record.tools,
  starterSkills: record.starterSkills,
  canLeadSquad: record.canLeadSquad,
  hireable: true,
  origin: 'company',
})

/**
 * A função `roleId`, se dá para contratar nela: do catálogo e contratável, ou própria desta
 * empresa. Senão, `null` (`findById` do repositório não olha a empresa).
 */
export async function hireableRoleOrNull(
  agentRoles: Pick<AgentRoleRepository, 'findById'>,
  companyId: string,
  roleId: string,
): Promise<RoleView | null> {
  const catalog = catalogRoleViews().find((role) => role.id === roleId)
  if (catalog) return catalog
  const record = await agentRoles.findById(roleId)
  return record?.companyId === companyId ? companyRoleView(record) : null
}

/** Como `hireableRoleOrNull`, mas sem a função → 404. */
export async function findHireableRole(
  agentRoles: Pick<AgentRoleRepository, 'findById'>,
  companyId: string,
  roleId: string,
): Promise<RoleView> {
  const role = await hireableRoleOrNull(agentRoles, companyId, roleId)
  if (!role) throw new AuthError('not_found', 'Função não encontrada.')
  return role
}

/** Funções que dá para contratar: o catálogo primeiro, depois as da empresa (mais antiga primeiro). */
export async function listHireableRoles(
  agentRoles: Pick<AgentRoleRepository, 'listByCompany'>,
  companyId: string,
): Promise<RoleView[]> {
  const own = await agentRoles.listByCompany(companyId)
  return [...catalogRoleViews(), ...own.map(companyRoleView)]
}
