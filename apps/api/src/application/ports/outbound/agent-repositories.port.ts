import type {
  AgentRepository,
  AgentRoleRepository,
  AgentTransactionRepositories,
  ChatMessageRepository,
  ChatRepository,
  CloudCommandRepository,
  ProjectRepository,
  ProjectRunnerRepository,
  RunEventRepository,
  RunnerRepository,
  RunRepository,
  TeamRepository,
} from '@capricorn/database'

/** Repositórios de projetos, agentes, equipes, funções, runners, chats e execuções (implementados em `@capricorn/database`). */
export interface AgentRepositories {
  readonly projects: ProjectRepository
  readonly agents: Pick<
    AgentRepository,
    'findById' | 'countByCompany' | 'listNameKeys' | 'hire'
  >
  readonly teams: TeamRepository
  readonly agentRoles: AgentRoleRepository
  readonly runners: RunnerRepository
  readonly projectRunners: ProjectRunnerRepository
  readonly cloudCommands: CloudCommandRepository
  readonly chats: ChatRepository
  readonly chatMessages: ChatMessageRepository
  readonly runs: RunRepository
  readonly runEvents: RunEventRepository
  /** Unidade de trabalho: as gravações de `work` entram juntas ou nenhuma entra. */
  transaction<T>(
    work: (repos: AgentTransactionRepositories) => Promise<T>,
  ): Promise<T>
}
