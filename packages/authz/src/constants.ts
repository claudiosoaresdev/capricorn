import type { AgentAction, Rank, Role } from './types.ts'

export const ROLES: readonly Role[] = ['owner', 'admin', 'member']

export const RANKS: readonly Rank[] = [
  'recruit',
  'operator',
  'specialist',
  'elite',
  'legend',
]

export const RANK_ORDER: Record<Rank, number> = {
  recruit: 0,
  operator: 1,
  specialist: 2,
  elite: 3,
  legend: 4,
}

export const AGENT_ACTIONS: readonly AgentAction[] = [
  'read',
  'edit',
  'run_command',
  'push',
  'merge',
  'plan',
  'hire',
]

// Cumulativo (spec 6.3): cada rank ganha o que o anterior já tinha.
export const RANK_DEFAULT_ACTIONS: Record<Rank, readonly AgentAction[]> = {
  recruit: ['read'],
  operator: ['read', 'edit'],
  specialist: ['read', 'edit', 'run_command'],
  elite: ['read', 'edit', 'run_command', 'push'],
  legend: ['read', 'edit', 'run_command', 'push', 'merge', 'plan', 'hire'],
}
