import {
  AGENT_MODELS,
  type AgentModel,
  defaultModelFor,
  EMPTY_PROFILE,
  findCatalogRole,
  type MemoryProfile,
  modelsForRank,
  type Personality,
  type Sector,
} from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import type {
  AgentDetailRecord,
  AgentRankName,
  AgentRepository,
  AgentRoleRepository,
} from '@capricorn/database'
import { agentIconFor } from '@capricorn/design-tokens'

/** Só o nome da pessoa (a `UserRepository` do auth serve). */
export interface PersonNames {
  findById(id: string): Promise<{ name: string } | null>
}

export interface AgentDetailDeps {
  readonly agents: Pick<AgentRepository, 'findDetail'>
  readonly agentRoles: Pick<AgentRoleRepository, 'findById'>
  readonly users: PersonNames
}

/** A ficha do agente como a tela vê. */
export interface AgentDetail {
  id: string
  name: string
  iconFace: number
  iconScheme: 'a' | 'b'
  rank: AgentRankName
  rankLocked: boolean
  /** `null` se a função não existe mais (ou o agente não tem uma). */
  role: {
    id: string
    title: string
    sector: Sector
    summary: string
    responsibilities: string[]
    canLeadSquad: boolean
  } | null
  squad: { id: string; name: string } | null
  personality: Personality | null
  modelId: string
  workModelId: string
  /** Todos os modelos; os acima do rank vêm travados. */
  models: (AgentModel & { locked: boolean })[]
  /** A nota e as tarefas chegam no marco 3. */
  score: null
  tasksDone: 0
  hiredAt: Date
  /** `null`: contratado pela Capri ou pelo sistema. */
  hiredBy: { name: string } | null
  memory: { profile: MemoryProfile; updatedAt: Date | null }
  canEdit: boolean
}

export const CAPRI_ROLE_ID = 'board.director'

/**
 * O modelo gravado como está, mesmo acima do rank (a ficha mostra travado); desconhecido ou
 * sem modelo vira `defaultModelFor(rank)`, como no resumo do chat.
 */
function shownModel(
  stored: string | null,
  rank: AgentDetailRecord['rank'],
): string {
  return stored !== null && AGENT_MODELS.some((model) => model.id === stored)
    ? stored
    : defaultModelFor(rank)
}

export const AGENT_NOT_FOUND = 'Agente não encontrado.'

/** O agente `agentId` se é desta empresa; senão (ou inexistente), 404. */
export async function findCompanyAgent(
  agents: Pick<AgentRepository, 'findDetail'>,
  companyId: string,
  agentId: string,
): Promise<AgentDetailRecord> {
  const record = await agents.findDetail(agentId)
  if (record?.companyId !== companyId) {
    throw new AuthError('not_found', AGENT_NOT_FOUND)
  }
  return record
}

/**
 * A função do agente: do catálogo ou própria desta empresa (`findById` não olha a empresa).
 * `null` se ele não tem uma ou ela não existe mais.
 */
export async function roleOf(
  agentRoles: AgentDetailDeps['agentRoles'],
  record: AgentDetailRecord,
): Promise<AgentDetail['role']> {
  if (record.roleId === null) return null
  const role =
    findCatalogRole(record.roleId) ?? (await agentRoles.findById(record.roleId))
  if (!role || ('companyId' in role && role.companyId !== record.companyId)) {
    return null
  }
  return {
    id: role.id,
    title: role.title,
    sector: role.sector,
    summary: role.summary,
    responsibilities: role.responsibilities,
    canLeadSquad: role.canLeadSquad,
  }
}

/** Monta a ficha: rosto gravado (ou o estável pelo id), função, modelos pelo rank e quem contratou. */
export async function toAgentDetail(
  deps: AgentDetailDeps,
  record: AgentDetailRecord,
  ability: PersonAbility,
): Promise<AgentDetail> {
  const icon =
    record.iconFace !== null && record.iconScheme !== null
      ? { face: record.iconFace, scheme: record.iconScheme }
      : agentIconFor(record.id)
  const hirer =
    record.hiredByUserId === null
      ? null
      : await deps.users.findById(record.hiredByUserId)
  return {
    id: record.id,
    name: record.name,
    iconFace: icon.face,
    iconScheme: icon.scheme,
    rank: record.rank,
    rankLocked: record.rankLocked,
    role: await roleOf(deps.agentRoles, record),
    squad:
      record.squadId !== null && record.squadName !== null
        ? { id: record.squadId, name: record.squadName }
        : null,
    personality: record.personality,
    modelId: shownModel(record.modelId, record.rank),
    workModelId: shownModel(record.workModelId, record.rank),
    models: modelsForRank(record.rank),
    score: null,
    tasksDone: 0,
    hiredAt: record.hiredAt,
    hiredBy: hirer ? { name: hirer.name } : null,
    memory: {
      profile: record.memoryProfile ?? EMPTY_PROFILE,
      updatedAt: record.memoryProfileUpdatedAt,
    },
    canEdit: ability.can('update', 'Agent'),
  }
}
