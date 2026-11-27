import type { PrismaClient } from '../generated/client.ts'

export type AgentRecord = {
  id: string
  companyId: string
  name: string
}

export interface AgentRepository {
  findById(id: string): Promise<AgentRecord | null>
  /** Quantos agentes a empresa tem (os que param quando o computador do projeto está desligado). */
  countByCompany(companyId: string): Promise<number>
}

export type PrismaAgentRepository = {
  agents: AgentRepository
}

export function createPrismaAgentRepository(
  prisma: PrismaClient,
): PrismaAgentRepository {
  return {
    agents: {
      async findById(id) {
        return prisma.agent.findUnique({
          where: { id },
          select: { id: true, companyId: true, name: true },
        })
      },
      async countByCompany(companyId) {
        return prisma.agent.count({ where: { companyId } })
      },
    },
  }
}
