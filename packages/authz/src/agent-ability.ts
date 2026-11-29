import { AbilityBuilder, createMongoAbility } from '@casl/ability'

import { RANK_DEFAULT_ACTIONS, RANK_ORDER } from './constants.ts'
import type {
  AgentAbility,
  AgentAction,
  AgentContext,
  AgentDecision,
  ProjectPolicy,
} from './types.ts'

const NO_POLICY: ProjectPolicy = { allowed: [], denied: [], ask: [] }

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

// No CASL a regra posterior vence: padrão do rank, `✓` do projeto, `!` do projeto, `—` do projeto, exceções
// ativas (ganham do `—`) e, por último, o veto de `hire`. O CASL só diz "faz sozinho"; a distinção entre pedir e negar fica em `decideAgentAction`.
export function defineAbilityForAgent(ctx: AgentContext): AgentAbility {
  const { can, cannot, build } = new AbilityBuilder<AgentAbility>(
    createMongoAbility,
  )

  can([...RANK_DEFAULT_ACTIONS[ctx.rank]], 'Project')

  for (const [id, policy] of Object.entries(ctx.projectPolicies)) {
    can([...policy.allowed], 'Project', { id })
  }

  for (const [id, policy] of Object.entries(ctx.projectPolicies)) {
    cannot([...policy.ask], 'Project', { id })
  }

  for (const [id, policy] of Object.entries(ctx.projectPolicies)) {
    cannot([...policy.denied], 'Project', { id })
  }

  for (const exception of ctx.exceptions) {
    if (RANK_ORDER[ctx.rank] >= RANK_ORDER[exception.grantedAtRank]) {
      can(exception.action, 'Project', { id: exception.projectId })
    }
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

  if (action === 'hire') return 'ask'
  if (hasActiveException(ctx, action, projectId)) return 'allow'
  if (policy.denied.includes(action)) return 'deny'
  if (policy.allowed.includes(action)) return 'allow'
  if (policy.ask.includes(action)) return 'ask'

  return RANK_DEFAULT_ACTIONS[ctx.rank].includes(action) ? 'allow' : 'ask'
}
