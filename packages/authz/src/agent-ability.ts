import { AbilityBuilder, createMongoAbility } from '@casl/ability'

import { RANK_DEFAULT_ACTIONS, RANK_ORDER } from './constants.ts'
import type {
  AgentAbility,
  AgentAction,
  AgentContext,
  AgentDecision,
  ProjectPolicy,
} from './types.ts'

const NO_POLICY: ProjectPolicy = { denied: [], ask: [] }

function hasActiveException(
  ctx: AgentContext,
  action: AgentAction,
  projectId: string,
): boolean {
  return ctx.exceptions.some(
    (exception) =>
      exception.projectId === projectId &&
      exception.action === action &&
      RANK_ORDER[ctx.rank] >= RANK_ORDER[exception.grantedAtRank],
  )
}

// No CASL a regra posterior vence: padrão do rank, `!` do projeto, exceções, `—` do projeto e, por último,
// o veto de `hire`. O CASL só diz "faz sozinho"; a distinção entre pedir e negar fica em `decideAgentAction`.
export function defineAbilityForAgent(ctx: AgentContext): AgentAbility {
  const { can, cannot, build } = new AbilityBuilder<AgentAbility>(
    createMongoAbility,
  )

  can([...RANK_DEFAULT_ACTIONS[ctx.rank]], 'Project')

  for (const [id, policy] of Object.entries(ctx.projectPolicies)) {
    cannot([...policy.ask], 'Project', { id })
  }

  for (const exception of ctx.exceptions) {
    if (RANK_ORDER[ctx.rank] >= RANK_ORDER[exception.grantedAtRank]) {
      can(exception.action, 'Project', { id: exception.projectId })
    }
  }

  for (const [id, policy] of Object.entries(ctx.projectPolicies)) {
    cannot([...policy.denied], 'Project', { id })
  }

  cannot('hire', 'Project')

  return build()
}

export function decideAgentAction(
  ctx: AgentContext,
  action: AgentAction,
  projectId: string,
): AgentDecision {
  const policy = ctx.projectPolicies[projectId] ?? NO_POLICY

  if (policy.denied.includes(action)) return 'deny'
  if (action === 'hire') return 'ask'

  const needsAsking =
    !RANK_DEFAULT_ACTIONS[ctx.rank].includes(action) ||
    policy.ask.includes(action)
  if (needsAsking && !hasActiveException(ctx, action, projectId)) return 'ask'

  return 'allow'
}
