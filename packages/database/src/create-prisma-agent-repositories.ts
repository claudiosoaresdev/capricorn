import type { PrismaClient } from './generated/client.ts'
import {
  createPrismaChatRepositories,
  type PrismaChatRepositories,
} from './repositories/prisma-chat.repository.ts'
import {
  createPrismaRunRepositories,
  type PrismaRunRepositories,
} from './repositories/prisma-run.repository.ts'
import {
  createPrismaRunnerRepositories,
  type PrismaRunnerRepositories,
} from './repositories/prisma-runner.repository.ts'

export type PrismaAgentRepositories = PrismaRunnerRepositories &
  PrismaChatRepositories &
  PrismaRunRepositories

/** Repositórios de runners, chats e execuções dos agentes, todos no mesmo cliente. */
export function createPrismaAgentRepositories(
  prisma: PrismaClient,
): PrismaAgentRepositories {
  return {
    ...createPrismaRunnerRepositories(prisma),
    ...createPrismaChatRepositories(prisma),
    ...createPrismaRunRepositories(prisma),
  }
}
