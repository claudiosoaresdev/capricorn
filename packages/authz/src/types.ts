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

export type PersonAbility = MongoAbility<
  [PersonAction, PersonSubject | ForcedSubject<PersonSubject>]
>
