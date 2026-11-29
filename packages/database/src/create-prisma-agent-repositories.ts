import type { PrismaClient } from './generated/client.ts'
import {
  createPrismaAgentMemoryRepository,
  createPrismaAgentRepository,
  type PrismaAgentMemoryRepository,
  type PrismaAgentRepository,
} from './repositories/prisma-agent.repository.ts'
import {
  createPrismaAgentRoleRepository,
  type PrismaAgentRoleRepository,
} from './repositories/prisma-agent-role.repository.ts'
import {
  createPrismaApprovalRepositories,
  type PrismaApprovalRepositories,
} from './repositories/prisma-approval.repository.ts'
import {
  type AuditEventRepository,
  PrismaAuditLog,
} from './repositories/prisma-audit-log.repository.ts'
import {
  createPrismaChatRepositories,
  type PrismaChatRepositories,
} from './repositories/prisma-chat.repository.ts'
import {
  createPrismaFeedRepository,
  type PrismaFeedRepository,
} from './repositories/prisma-feed.repository.ts'
import {
  createPrismaPermissionExceptionRepositories,
  type PrismaPermissionExceptionRepositories,
} from './repositories/prisma-permission-exception.repository.ts'
import {
  createPrismaPlanRepository,
  type PrismaPlanRepository,
} from './repositories/prisma-plan.repository.ts'
import {
  createPrismaProjectRepositories,
  type PrismaProjectRepositories,
} from './repositories/prisma-project.repository.ts'
import {
  createPrismaRunRepositories,
  type PrismaRunRepositories,
} from './repositories/prisma-run.repository.ts'
import {
  createPrismaCloudCommandRepository,
  createPrismaRunnerRepositories,
  type PrismaCloudCommandRepository,
  type PrismaRunnerRepositories,
} from './repositories/prisma-runner.repository.ts'
import {
  createPrismaSpendingRepositories,
  type PrismaSpendingRepositories,
} from './repositories/prisma-spending.repository.ts'
import {
  createPrismaTeamRepository,
  type PrismaTeamRepository,
} from './repositories/prisma-team.repository.ts'
import { INTERACTIVE_TRANSACTION } from './repositories/transaction-options.ts'

/**
 * Repositórios disponíveis dentro de `transaction`: execuções, eventos, mensagens, a fila de
 * comandos, os pedidos do Sua vez, o perfil da memória dos agentes, os planos e o feed.
 */
export type AgentTransactionRepositories = PrismaChatRepositories &
  PrismaRunRepositories &
  PrismaApprovalRepositories &
  PrismaPermissionExceptionRepositories &
  PrismaCloudCommandRepository &
  PrismaAgentMemoryRepository &
  PrismaPlanRepository &
  PrismaFeedRepository

export type PrismaAgentRepositories = PrismaRunnerRepositories &
  PrismaChatRepositories &
  PrismaRunRepositories &
  PrismaProjectRepositories &
  PrismaAgentRepository &
  PrismaTeamRepository &
  PrismaAgentRoleRepository &
  PrismaApprovalRepositories &
  PrismaPermissionExceptionRepositories &
  PrismaSpendingRepositories &
  PrismaPlanRepository &
  PrismaFeedRepository & {
    /** Leitura da auditoria (linha do tempo do agente na ficha). */
    auditEvents: AuditEventRepository
    /**
     * Unidade de trabalho: tudo o que `work` grava pelos repositórios recebidos entra numa
     * transação só (tudo ou nada). Erro dentro de `work` desfaz e é relançado.
     */
    transaction<T>(
      work: (repos: AgentTransactionRepositories) => Promise<T>,
    ): Promise<T>
  }

/** Repositórios de projetos, runners, chats, execuções, equipes, funções dos agentes, planos e feed, todos no mesmo cliente. */
export function createPrismaAgentRepositories(
  prisma: PrismaClient,
): PrismaAgentRepositories {
  return {
    ...createPrismaRunnerRepositories(prisma),
    ...createPrismaChatRepositories(prisma),
    ...createPrismaRunRepositories(prisma),
    ...createPrismaProjectRepositories(prisma),
    ...createPrismaAgentRepository(prisma),
    ...createPrismaTeamRepository(prisma),
    ...createPrismaAgentRoleRepository(prisma),
    ...createPrismaApprovalRepositories(prisma),
    ...createPrismaPermissionExceptionRepositories(prisma),
    ...createPrismaSpendingRepositories(prisma),
    ...createPrismaPlanRepository(prisma),
    ...createPrismaFeedRepository(prisma),
    auditEvents: new PrismaAuditLog(prisma),
    transaction: (work) =>
      prisma.$transaction(
        (tx) =>
          work({
            ...createPrismaChatRepositories(tx),
            ...createPrismaRunRepositories(tx),
            ...createPrismaApprovalRepositories(tx),
            ...createPrismaPermissionExceptionRepositories(tx),
            ...createPrismaCloudCommandRepository(tx),
            ...createPrismaAgentMemoryRepository(tx),
            ...createPrismaPlanRepository(tx),
            ...createPrismaFeedRepository(tx),
          }),
        INTERACTIVE_TRANSACTION,
      ),
  }
}
