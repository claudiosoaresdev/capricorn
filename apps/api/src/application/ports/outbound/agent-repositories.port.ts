import type {
  ChatMessageRepository,
  ChatRepository,
  CloudCommandRepository,
  ProjectRepository,
  ProjectRunnerRepository,
  RunEventRepository,
  RunnerRepository,
  RunRepository,
} from '@capricorn/database'

/** Repositórios de projetos, runners, chats e execuções (implementados em `@capricorn/database`). */
export interface AgentRepositories {
  readonly projects: ProjectRepository
  readonly runners: RunnerRepository
  readonly projectRunners: ProjectRunnerRepository
  readonly cloudCommands: CloudCommandRepository
  readonly chats: ChatRepository
  readonly chatMessages: ChatMessageRepository
  readonly runs: RunRepository
  readonly runEvents: RunEventRepository
}
