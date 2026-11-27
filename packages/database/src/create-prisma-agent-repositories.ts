import type { PrismaClient } from './generated/client.ts'
import {
  createPrismaChatRepositories,
  type PrismaChatRepositories,
} from './repositories/prisma-chat.repository.ts'
import {
  createPrismaProjectRepositories,
  type PrismaProjectRepositories,
} from './repositories/prisma-project.repository.ts'
import {
  createPrismaRunRepositories,
  type PrismaRunRepositories,
} from './repositories/prisma-run.repository.ts'
import {
  createPrismaRunnerRepositories,
  type PrismaRunnerRepositories,
} from './repositories/prisma-runner.repository.ts'
import { INTERACTIVE_TRANSACTION } from './repositories/transaction-options.ts'

/** Repositórios disponíveis dentro de `transaction`: execuções, eventos e mensagens. */
export type AgentTransactionRepositories = PrismaChatRepositories &
  PrismaRunRepositories

export type PrismaAgentRepositories = PrismaRunnerRepositories &
  PrismaChatRepositories &
  PrismaRunRepositories &
  PrismaProjectRepositories & {
    /**
     * Unidade de trabalho: tudo o que `work` grava pelos repositórios recebidos entra numa
     * transação só (tudo ou nada). Erro dentro de `work` desfaz e é relançado.
     */
    transaction<T>(
      work: (repos: AgentTransactionRepositories) => Promise<T>,
    ): Promise<T>
  }

/** Repositórios de projetos, runners, chats e execuções dos agentes, todos no mesmo cliente. */
export function createPrismaAgentRepositories(
  prisma: PrismaClient,
): PrismaAgentRepositories {
  return {
    ...createPrismaRunnerRepositories(prisma),
    ...createPrismaChatRepositories(prisma),
    ...createPrismaRunRepositories(prisma),
    ...createPrismaProjectRepositories(prisma),
    transaction: (work) =>
      prisma.$transaction(
        (tx) =>
          work({
            ...createPrismaChatRepositories(tx),
            ...createPrismaRunRepositories(tx),
          }),
        INTERACTIVE_TRANSACTION,
      ),
  }
}
