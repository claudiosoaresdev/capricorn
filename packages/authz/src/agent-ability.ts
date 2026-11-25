import { AbilityBuilder, createMongoAbility, subject } from '@casl/ability'

import { RANK_DEFAULT_ACTIONS, RANK_ORDER } from './constants.ts'
import type { AgentAbility, AgentAction, AgentContext } from './types.ts'

// No CASL a regra posterior vence: padrão do rank, restrições, exceções e, por último, o veto de `hire`.
export function defineAbilityForAgent(ctx: AgentContext): AgentAbility {
  const { can, cannot, build } = new AbilityBuilder<AgentAbility>(
    createMongoAbility,
  )

  can([...RANK_DEFAULT_ACTIONS[ctx.rank]], 'Project')

  for (const [id, actions] of Object.entries(ctx.projectRestrictions)) {
    cannot([...actions], 'Project', { id })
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
): 'allow' | 'ask' {
  return defineAbilityForAgent(ctx).can(
    action,
    subject('Project', { id: projectId }),
  )
    ? 'allow'
    : 'ask'
}
