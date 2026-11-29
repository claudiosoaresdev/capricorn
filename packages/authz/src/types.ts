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

export interface ProjectPolicy {
  /** `✓` do projeto: faz sozinho, mesmo acima do padrão do rank. */
  allowed: readonly AgentAction[]
  /** `—` do projeto: não pode de vez, a não ser exceção ativa. */
  denied: readonly AgentAction[]
  /** `!` do projeto: pede a Sua vez, a não ser que haja exceção ativa. */
  ask: readonly AgentAction[]
}

export type AgentDecision = 'allow' | 'ask' | 'deny'

export interface AgentContext {
  kind: 'agent'
  agentId: string
  companyId: string
  rank: Rank
  projectPolicies: Readonly<Record<string, ProjectPolicy>>
  exceptions: readonly AgentException[]
}

export type AgentAbility = MongoAbility<
  [AgentAction, 'Project' | (ForcedSubject<'Project'> & { id: string })]
>

export interface PersonContext {
  kind: 'person'
  userId: string
  companyId: string
  role: Role
  projectIds: readonly string[]
}

export type PersonAction =
  | 'manage'
  | 'read'
  | 'create'
  | 'update'
  | 'delete'
  | 'approve'
  | 'reject'
  | 'revoke'
  | 'hire'
  | 'lock'
  | 'choose'

export type PersonSubject =
  | 'Billing'
  | 'Company'
  | 'Project'
  | 'ProjectMember'
  | 'Approval'
  | 'Invite'
  | 'Membership'
  | 'Agent'
  | 'Rank'
  | 'Legend'
  | 'PermissionException'
  | 'ProjectRankRestriction'
  | 'Budget'
  | 'AuditLog'
  | 'ModelRankTable'
  | 'Team'
  | 'Squad'

export type PersonAbility = MongoAbility<
  [PersonAction, PersonSubject | ForcedSubject<PersonSubject>]
>
