import {
  type AgentPermissions,
  FLOW_ACTIONS,
  type PermissionRequest,
} from '@capricorn/agents'
import {
  type AgentAction,
  type AgentContext,
  decideAgentAction,
  type ProjectPolicy,
  type Rank,
} from '@capricorn/authz'
import type {
  PermissionExceptionRepository,
  ProjectRepository,
} from '@capricorn/database'

/** O payload do pedido de permissão: o que o runner pediu e a execução que espera. */
export type PermissionApprovalPayload = PermissionRequest & {
  runId: string
  /** "Sempre para {agente} neste projeto", marcado na aprovação (só Dono e Admin). */
  always?: boolean
}

export interface AgentPermissionsDeps {
  readonly projects: Pick<ProjectRepository, 'findRankPolicies'>
  readonly permissionExceptions: Pick<
    PermissionExceptionRepository,
    'listActive'
  >
}

export interface AgentPermissionsInput {
  readonly agentId: string
  /** O rank de hoje do agente. */
  readonly rank: Rank
  readonly projectId: string
}

/** Ação e rank do Prisma (`RUN_COMMAND`, `OPERATOR`) para os do `authz` (`run_command`, `operator`). */
const lower = <T extends string>(value: T) =>
  value.toLowerCase() as Lowercase<T>

/**
 * O nível (`allow | ask | deny`) de cada ação do fluxo para o agente no projeto, agora: o
 * padrão do rank, a linha do rank na matriz do projeto (o ✓ libera mesmo acima do rank) e as
 * exceções "Sempre para" ativas (ganham do —).
 */
export async function permissionsFor(
  deps: AgentPermissionsDeps,
  { agentId, rank, projectId }: AgentPermissionsInput,
): Promise<AgentPermissions> {
  const [policies, exceptions] = await Promise.all([
    deps.projects.findRankPolicies(projectId),
    deps.permissionExceptions.listActive(agentId, projectId),
  ])
  const row = policies.find((policy) => lower(policy.rank) === rank)
  const policy: ProjectPolicy = {
    allowed: row?.allowedActions.map(lower) ?? [],
    denied: row?.deniedActions.map(lower) ?? [],
    ask: row?.approvalActions.map(lower) ?? [],
  }
  const ctx: AgentContext = {
    kind: 'agent',
    agentId,
    // `decideAgentAction` não lê a empresa: o projeto já é da empresa do agente
    companyId: '',
    rank,
    projectPolicies: { [projectId]: policy },
    exceptions: exceptions.map((exception) => ({
      projectId: exception.projectId,
      action: lower(exception.action),
      grantedAtRank: lower(exception.grantedAtRank),
    })),
  }
  return Object.fromEntries(
    FLOW_ACTIONS.map((action) => [
      action,
      decideAgentAction(ctx, lower(action) satisfies AgentAction, projectId),
    ]),
  ) as AgentPermissions
}
