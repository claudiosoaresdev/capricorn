import type { ForcedSubject, MongoAbility } from '@casl/ability'

export type Role = 'owner' | 'admin' | 'member'

export type Rank = 'recruit' | 'operator' | 'specialist' | 'elite' | 'legend'

export type AgentAction =
  'read' | 'edit' | 'run_command' | 'push' | 'merge' | 'plan' | 'hire'

export interface AgentException {
  projectId: string
  action: AgentAction
  grantedAtRank: Rank
}

export interface AgentContext {
  kind: 'agent'
  agentId: string
  companyId: string
  rank: Rank
  projectRestrictions: Readonly<Record<string, readonly AgentAction[]>>
  exceptions: readonly AgentException[]
}

export type AgentAbility = MongoAbility<
  [AgentAction, 'Project' | (ForcedSubject<'Project'> & { id: string })]
>
