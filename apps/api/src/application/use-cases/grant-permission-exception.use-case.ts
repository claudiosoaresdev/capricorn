import type { PermissionAction } from '@capricorn/agents'
import { type AuditLog, AuthError } from '@capricorn/auth'
import type { PersonAbility, PersonContext } from '@capricorn/authz'
import type {
  AgentRepository,
  PermissionExceptionRepository,
} from '@capricorn/database'

import { ConflictError } from '../errors.js'
import {
  assertProjectVisible,
  type GetProjectPermissionsDeps,
} from './get-project-permissions.use-case.js'

export const GRANT_FORBIDDEN_MESSAGE = 'Só Dono ou Admin dão exceções.'
export const AGENT_NOT_FOUND_MESSAGE = 'Agente não encontrado.'
export const EXCEPTION_EXISTS_MESSAGE =
  'Este agente já tem essa exceção neste projeto.'

export interface GrantPermissionExceptionDeps {
  readonly projects: GetProjectPermissionsDeps['projects']
  readonly agents: Pick<AgentRepository, 'findDetail'>
  readonly permissionExceptions: Pick<
    PermissionExceptionRepository,
    'create' | 'listActive'
  >
  readonly audit: AuditLog
  readonly clock: GetProjectPermissionsDeps['clock']
}

export interface GrantPermissionExceptionInput {
  readonly ability: PersonAbility
  readonly person: PersonContext
  readonly companyId: string
  readonly projectId: string
  readonly agentId: string
  /** Só as editáveis da matriz (`READ`, `EDIT`, `RUN_COMMAND`, `PUSH`). */
  readonly action: PermissionAction
}

/**
 * Dá uma exceção "Sempre para" pela tela de permissões (só Dono e Admin): vale no rank de hoje
 * do agente e ganha do — do projeto. Projeto fora do alcance ou agente de outra empresa → 404;
 * já há uma ativa igual → 409 `exception_exists`. Audita `permission.exception_granted`.
 */
export class GrantPermissionException {
  constructor(private readonly deps: GrantPermissionExceptionDeps) {}

  async execute(input: GrantPermissionExceptionInput): Promise<{ id: string }> {
    const { ability, person, companyId, projectId, agentId, action } = input
    if (ability.cannot('create', 'PermissionException')) {
      throw new AuthError('forbidden', GRANT_FORBIDDEN_MESSAGE)
    }
    await assertProjectVisible(this.deps, { person, companyId, projectId })
    const agent = await this.deps.agents.findDetail(agentId)
    if (!agent || agent.companyId !== companyId) {
      throw new AuthError('not_found', AGENT_NOT_FOUND_MESSAGE)
    }
    const active = await this.deps.permissionExceptions.listActive(
      agentId,
      projectId,
    )
    if (active.some((exception) => exception.action === action)) {
      throw new ConflictError('exception_exists', EXCEPTION_EXISTS_MESSAGE)
    }
    const { id } = await this.deps.permissionExceptions.create({
      agentId,
      projectId,
      action,
      grantedById: person.userId,
      grantedAtRank: agent.rank.toUpperCase() as Uppercase<typeof agent.rank>,
      createdAt: this.deps.clock.now(),
    })
    await this.deps.audit.record({
      companyId,
      actorType: 'person',
      actorId: person.userId,
      action: 'permission.exception_granted',
      subjectType: 'PermissionException',
      subjectId: id,
      outcome: 'success',
      metadata: { projectId, agentId, action, source: 'manual' },
    })
    return { id }
  }
}
