import {
  AGENT_ACTIONS,
  type AgentAction,
  decideAgentAction,
  type Rank,
  RANK_ORDER,
  RANKS,
} from '@capricorn/authz'

/**
 * Célula da matriz: o rank faz sozinho (`allow`), o rank não tem (`none`,
 * "—") ou sempre pede na Sua vez (`ask`, só "Contratar").
 */
export type AgentPermissionCell = 'allow' | 'none' | 'ask'

export type AgentPermissionRow = {
  rank: Rank
  /** 1 (Recruta) a 5 (Lenda): quantas barras "▮" o rank tem. */
  level: number
  cells: { action: AgentAction; value: AgentPermissionCell }[]
}

/**
 * Padrão de cada rank, sem restrições nem exceções de projeto (Paper
 * AUTH-11), calculado por `decideAgentAction` de `@capricorn/authz`.
 */
export function agentPermissionMatrix(): {
  actions: readonly AgentAction[]
  rows: AgentPermissionRow[]
} {
  const rows = RANKS.map((rank) => {
    const ctx = {
      kind: 'agent' as const,
      agentId: 'matrix',
      companyId: 'matrix',
      rank,
      projectRestrictions: {},
      exceptions: [],
    }
    return {
      rank,
      level: RANK_ORDER[rank] + 1,
      cells: AGENT_ACTIONS.map((action) => {
        const allowed = decideAgentAction(ctx, action, 'matrix') === 'allow'
        const value: AgentPermissionCell = allowed
          ? 'allow'
          : action === 'hire'
            ? 'ask'
            : 'none'
        return { action, value }
      }),
    }
  })
  return { actions: AGENT_ACTIONS, rows }
}
