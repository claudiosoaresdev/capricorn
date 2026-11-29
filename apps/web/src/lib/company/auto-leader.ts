import { effectiveSquadLeader } from '@capricorn/agents'

import type { AgentCard } from '@/lib/api/types'

/**
 * Quem lideraria automaticamente estes agentes: maior rank cuja função lidera,
 * empate pelo contratado primeiro (a mesma regra da API).
 */
export function autoLeaderOf(
  agents: readonly AgentCard[],
): AgentCard | undefined {
  const leader = effectiveSquadLeader(
    agents.map((agent) => ({ ...agent, hiredAt: new Date(agent.hiredAt) })),
    { mode: 'auto', leaderId: null },
  )
  return agents.find((agent) => agent.id === leader?.id)
}
