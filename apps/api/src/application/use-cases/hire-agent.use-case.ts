import {
  defaultModelFor,
  nameKey,
  type Personality,
  type Sector,
} from '@capricorn/agents'
import type { AuditLog } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import {
  type AgentRepository,
  type AgentRoleRepository,
  NameTakenError,
  SquadNameTakenError,
  type TeamRepository,
} from '@capricorn/database'

import { ConflictError, UnprocessableError } from '../errors.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import { assertCanHire, findHireableRole } from './agent-roles.js'

export interface HireAgentDeps {
  readonly agents: Pick<AgentRepository, 'listNameKeys' | 'hire'>
  readonly agentRoles: Pick<AgentRoleRepository, 'findById'>
  readonly teams: Pick<TeamRepository, 'listTree'>
  readonly audit: AuditLog
  readonly clock: ClockPort
  readonly ids: IdGeneratorPort
}

export interface HireAgentInput {
  readonly ability: PersonAbility
  readonly companyId: string
  readonly userId: string
  readonly roleId: string
  readonly name: string
  readonly iconFace: number
  readonly iconScheme: 'a' | 'b'
  readonly personality: Personality
  /** Squad existente do setor da função, ou um novo criado junto. Sem squad → 422. */
  readonly squad?: { id: string } | { newName: string } | undefined
}

const NAME_TAKEN = 'Já existe um agente ativo com esse nome.'
const SQUAD_NAME_TAKEN = 'Já existe um squad com esse nome.'
const SQUAD_REQUIRED = 'Escolha um squad da equipe da função.'

/** Nome reservado: a Capri tem nome fixo e é única na empresa. */
const RESERVED_NAME_KEYS: ReadonlySet<string> = new Set(['capri'])

/** Sem pontas e com um espaço só entre as palavras, igual ao que o `nameKey` compara. */
const tidyName = (name: string) => name.trim().replace(/\s+/g, ' ')

/**
 * Contrata o agente (Dono ou Admin): nasce recruta, com o modelo padrão do rank, no squad
 * escolhido (do setor da função) ou num squad novo. Nome repetido (pela caixa e espaços) ou
 * reservado → 409 `name_taken`; a checagem final é a do banco, que vence corridas.
 */
export class HireAgent {
  constructor(private readonly deps: HireAgentDeps) {}

  async execute(
    input: HireAgentInput,
  ): Promise<{ id: string; name: string; squadId: string }> {
    assertCanHire(input.ability)
    const role = await findHireableRole(
      this.deps.agentRoles,
      input.companyId,
      input.roleId,
    )
    const squad = await this.checkSquad(input, role.sector)
    const name = tidyName(input.name)
    const key = nameKey(name)
    const taken = await this.deps.agents.listNameKeys(input.companyId)
    if (RESERVED_NAME_KEYS.has(key) || taken.includes(key)) {
      throw new ConflictError('name_taken', NAME_TAKEN)
    }

    const modelId = defaultModelFor('recruit')
    const hired = await this.hire({
      id: this.deps.ids.next(),
      companyId: input.companyId,
      name,
      iconFace: input.iconFace,
      iconScheme: input.iconScheme,
      sector: role.sector,
      roleId: role.id,
      personality: input.personality,
      modelId,
      workModelId: modelId,
      hiredByUserId: input.userId,
      hiredAt: this.deps.clock.now(),
      squad,
    })
    await this.deps.audit.record({
      companyId: input.companyId,
      actorType: 'person',
      actorId: input.userId,
      action: 'agent.hired',
      subjectType: 'Agent',
      subjectId: hired.id,
      outcome: 'success',
      metadata: { roleId: role.id, squadId: hired.squadId },
    })
    return hired
  }

  /** O repositório não confere empresa nem setor do squad: a regra fica aqui. */
  private async checkSquad(
    input: HireAgentInput,
    sector: Sector,
  ): Promise<{ id: string } | { newName: string }> {
    const { squad } = input
    if (squad === undefined) {
      throw new UnprocessableError('squad_required', SQUAD_REQUIRED)
    }
    if ('newName' in squad) return { newName: squad.newName }
    const tree = await this.deps.teams.listTree(input.companyId)
    const team = tree.find((t) => t.sector === sector)
    if (!team?.squads.some((s) => s.id === squad.id)) {
      throw new UnprocessableError('squad_required', SQUAD_REQUIRED)
    }
    return { id: squad.id }
  }

  private async hire(
    request: Parameters<HireAgentDeps['agents']['hire']>[0],
  ): ReturnType<HireAgentDeps['agents']['hire']> {
    try {
      return await this.deps.agents.hire(request)
    } catch (error) {
      if (error instanceof NameTakenError) {
        throw new ConflictError('name_taken', NAME_TAKEN)
      }
      if (error instanceof SquadNameTakenError) {
        throw new ConflictError('squad_name_taken', SQUAD_NAME_TAKEN)
      }
      throw error
    }
  }
}
