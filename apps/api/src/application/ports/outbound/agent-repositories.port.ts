import type {
  AgentRepository,
  AgentRoleRepository,
  AgentTransactionRepositories,
  ApprovalRepository,
  AuditEventRepository,
  ChatMessageRepository,
  ChatRepository,
  CloudCommandRepository,
  FeedRepository,
  PermissionExceptionRepository,
  PlanRepository,
  ProjectRepository,
  ProjectRunnerRepository,
  RunEventRepository,
  RunnerRepository,
  RunnerRequestRepository,
  RunRepository,
  SpendingRepository,
  TeamRepository,
} from '@capricorn/database'

/** Repositórios de projetos, agentes, equipes, funções, runners, chats, execuções, planos, feed e auditoria (implementados em `@capricorn/database`). */
export interface AgentRepositories {
  readonly projects: ProjectRepository
  readonly agents: Pick<
    AgentRepository,
    | 'findById'
    | 'countByCompany'
    | 'listNameKeys'
    | 'hire'
    | 'findDetail'
    | 'update'
    | 'updateMemoryProfile'
  >
  readonly teams: TeamRepository
  readonly agentRoles: AgentRoleRepository
  readonly runners: RunnerRepository
  readonly projectRunners: ProjectRunnerRepository
  readonly cloudCommands: CloudCommandRepository
  /** Pedidos da nuvem ao runner que esperam resposta (escolher pasta, ler pasta, ligar projeto). */
  readonly runnerRequests: RunnerRequestRepository
  readonly chats: ChatRepository
  readonly chatMessages: ChatMessageRepository
  readonly runs: RunRepository
  readonly runEvents: RunEventRepository
  readonly approvals: ApprovalRepository
  /** Exceções "Sempre para" (agente, projeto, ação) que liberam o que pediria a Sua vez. */
  readonly permissionExceptions: PermissionExceptionRepository
  readonly spending: SpendingRepository
  /** Planos da Capri e as tarefas deles (máquina de estados do marco 5). */
  readonly plans: PlanRepository
  /** Feed do projeto: threads (Geral e por tarefa), posts e menções. */
  readonly feed: FeedRepository
  /** Leitura da auditoria (a gravação é a `AuditLog` do auth). */
  readonly auditEvents: AuditEventRepository
  /** Unidade de trabalho: as gravações de `work` entram juntas ou nenhuma entra. */
  transaction<T>(
    work: (repos: AgentTransactionRepositories) => Promise<T>,
  ): Promise<T>
}
