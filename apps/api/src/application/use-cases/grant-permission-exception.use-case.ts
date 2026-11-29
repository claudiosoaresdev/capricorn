import type { PermissionAction } from '@capricorn/agents'
import { type AuditLog, AuthError } from '@capricorn/auth'
import {
  type PersonAbility,
  type PersonContext,
  RANK_ORDER,
} from '@capricorn/authz'
import type {
  AgentRepository,
  PermissionExceptionRepository,
} from '@capricorn/database'

import { ConflictError } from '../errors.js'
import {
  assertProjectVisible,
  type GetProjectPermissionsDeps,
} from './get-project-permissions.use-case.js'

const lower = <T extends string>(value: T) =>
  value.toLowerCase() as Lowercase<T>

export const GRANT_FORBIDDEN_MESSAGE = 'Só Dono ou Admin dão exceções.'
export const AGENT_NOT_FOUND_MESSAGE = 'Agente não encontrado.'
export const EXCEPTION_EXISTS_MESSAGE =
  'Este agente já tem essa exceção neste projeto.'

export interface GrantPermissionExceptionDeps {
  readonly projects: GetProjectPermissionsDeps['projects']
  readonly agents: Pick<AgentRepository, 'findDetail'>
  readonly permissionExceptions: Pick<
    PermissionExceptionRepository,
    'create' | 'listActive' | 'revoke'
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
 * já há uma ativa igual (que vale no rank de hoje) → 409 `exception_exists`; as "caídas" da
 * mesma ação são revogadas (`rank_dropped`) antes de criar a nova. Audita `permission.exception_granted`.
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
    const sameAction = active.filter((exception) => exception.action === action)
    // "caída" (concedida num rank acima do de hoje) não vale e não tem Revogar na tela: não
    // conta como repetida; sai de cena aqui para a nova ocupar o lugar.
    const [fallen, valid] = [
      sameAction.filter(
        (exception) =>
          RANK_ORDER[agent.rank] < RANK_ORDER[lower(exception.grantedAtRank)],
      ),
      sameAction.filter(
        (exception) =>
          RANK_ORDER[agent.rank] >= RANK_ORDER[lower(exception.grantedAtRank)],
      ),
    ]
    if (valid.length > 0) {
      throw new ConflictError('exception_exists', EXCEPTION_EXISTS_MESSAGE)
    }
    const now = this.deps.clock.now()
    for (const exception of fallen) {
      await this.deps.permissionExceptions.revoke(
        exception.id,
        projectId,
        person.userId,
        'rank_dropped',
        now,
      )
    }
    const { id } = await this.deps.permissionExceptions.create({
      agentId,
      projectId,
      action,
      grantedById: person.userId,
      grantedAtRank: agent.rank.toUpperCase() as Uppercase<typeof agent.rank>,
      createdAt: now,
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
