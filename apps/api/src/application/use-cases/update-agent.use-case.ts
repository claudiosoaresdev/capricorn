import { isModelAllowed, nameKey, type Personality } from '@capricorn/agents'
import { type AuditLog, AuthError } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import {
  type AgentDetailRecord,
  type AgentPatch,
  type AgentRepository,
  NameTakenError,
} from '@capricorn/database'

import { ConflictError, UnprocessableError } from '../errors.js'
import {
  type AgentDetail,
  type AgentDetailDeps,
  CAPRI_ROLE_ID,
  findCompanyAgent,
  toAgentDetail,
} from './agent-detail.js'
import {
  NAME_TAKEN_MESSAGE,
  RESERVED_NAME_KEYS,
  tidyName,
} from './agent-roles.js'

export interface UpdateAgentDeps extends AgentDetailDeps {
  readonly agents: Pick<
    AgentRepository,
    'findDetail' | 'listNameKeys' | 'update'
  >
  readonly audit: AuditLog
}

export interface UpdateAgentInput {
  readonly ability: PersonAbility
  readonly companyId: string
  readonly userId: string
  readonly agentId: string
  readonly patch: {
    readonly name?: string | undefined
    readonly personality?: Personality | undefined
    readonly modelId?: string | undefined
    readonly workModelId?: string | undefined
  }
}

export const EDIT_FORBIDDEN_MESSAGE = 'Só Dono e Admin editam esta ficha.'

const MODEL_FIELDS = ['modelId', 'workModelId'] as const

type AuditChange = { action: string; metadata: Record<string, unknown> }

/**
 * Edita a ficha (Dono ou Admin): nome, personalidade e modelos. Tudo é conferido antes de
 * gravar; cada mudança de fato vira um evento de auditoria. Mandar o valor atual não muda nada.
 */
export class UpdateAgent {
  constructor(private readonly deps: UpdateAgentDeps) {}

  async execute(input: UpdateAgentInput): Promise<AgentDetail> {
    if (!input.ability.can('update', 'Agent')) {
      throw new AuthError('forbidden', EDIT_FORBIDDEN_MESSAGE)
    }
    const record = await findCompanyAgent(
      this.deps.agents,
      input.companyId,
      input.agentId,
    )
    const patch: AgentPatch = {}
    const changes: AuditChange[] = []

    await this.checkName(input, record, patch, changes)
    this.checkModels(input, record, patch, changes)
    const { personality } = input.patch
    if (
      personality !== undefined &&
      JSON.stringify(personality) !== JSON.stringify(record.personality)
    ) {
      patch.personality = personality
      changes.push({
        action: 'agent.personality_changed',
        metadata: { from: record.personality, to: personality },
      })
    }

    if (changes.length > 0) {
      await this.update(record.id, patch)
      for (const { action, metadata } of changes) {
        await this.deps.audit.record({
          companyId: input.companyId,
          actorType: 'person',
          actorId: input.userId,
          action,
          subjectType: 'Agent',
          subjectId: record.id,
          outcome: 'success',
          metadata,
        })
      }
    }
    const fresh = await findCompanyAgent(
      this.deps.agents,
      input.companyId,
      record.id,
    )
    return toAgentDetail(this.deps, fresh, input.ability)
  }

  /** Capri não muda de nome (422); nome de outro agente ou reservado → 409. */
  private async checkName(
    input: UpdateAgentInput,
    record: AgentDetailRecord,
    patch: AgentPatch,
    changes: AuditChange[],
  ): Promise<void> {
    if (input.patch.name === undefined) return
    const name = tidyName(input.patch.name)
    if (name === record.name) return
    if (record.roleId === CAPRI_ROLE_ID) {
      throw new UnprocessableError('name_fixed', 'A Capri tem nome fixo.')
    }
    const key = nameKey(name)
    if (key !== record.nameKey) {
      const taken = await this.deps.agents.listNameKeys(input.companyId)
      if (RESERVED_NAME_KEYS.has(key) || taken.includes(key)) {
        throw new ConflictError('name_taken', NAME_TAKEN_MESSAGE)
      }
    }
    patch.name = name
    changes.push({
      action: 'agent.renamed',
      metadata: { from: record.name, to: name },
    })
  }

  /** Só modelos liberados pelo rank atual (os travados aparecem, mas não se escolhem). */
  private checkModels(
    input: UpdateAgentInput,
    record: AgentDetailRecord,
    patch: AgentPatch,
    changes: AuditChange[],
  ): void {
    for (const field of MODEL_FIELDS) {
      const modelId = input.patch[field]
      if (modelId === undefined) continue
      if (!isModelAllowed(modelId, record.rank)) {
        throw new UnprocessableError(
          'model_above_rank',
          `Modelo acima do rank de ${record.name}.`,
        )
      }
      if (modelId === record[field]) continue
      patch[field] = modelId
      changes.push({
        action: 'agent.model_changed',
        metadata: { field, from: record[field], to: modelId },
      })
    }
  }

  private async update(id: string, patch: AgentPatch): Promise<void> {
    try {
      await this.deps.agents.update(id, patch)
    } catch (error) {
      if (error instanceof NameTakenError) {
        throw new ConflictError('name_taken', NAME_TAKEN_MESSAGE)
      }
      throw error
    }
  }
}
