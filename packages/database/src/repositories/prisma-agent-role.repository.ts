import type { Sector } from '@capricorn/agents'

import type { AgentRole as AgentRoleRow, Prisma } from '../generated/client.ts'

/** Função própria da empresa (as do catálogo ficam no código, em @capricorn/agents). */
export type AgentRoleRecord = {
  id: string
  companyId: string
  sector: Sector
  title: string
  summary: string
  responsibilities: string[]
  tools: string[]
  starterSkills: string[]
  canLeadSquad: boolean
  createdByUserId: string
  createdAt: Date
}

export interface AgentRoleRepository {
  /** Funções da empresa, da mais antiga para a mais nova. */
  listByCompany(companyId: string): Promise<AgentRoleRecord[]>
  create(role: AgentRoleRecord): Promise<AgentRoleRecord>
  findById(id: string): Promise<AgentRoleRecord | null>
}

export type PrismaAgentRoleRepository = {
  agentRoles: AgentRoleRepository
}

const toRecord = (row: AgentRoleRow): AgentRoleRecord => ({
  ...row,
  sector: row.sector as Sector,
})

export function createPrismaAgentRoleRepository(
  prisma: Prisma.TransactionClient,
): PrismaAgentRoleRepository {
  return {
    agentRoles: {
      async listByCompany(companyId) {
        const rows = await prisma.agentRole.findMany({
          where: { companyId },
          orderBy: { createdAt: 'asc' },
        })
        return rows.map(toRecord)
      },
      async create(role) {
        return toRecord(await prisma.agentRole.create({ data: role }))
      },
      async findById(id) {
        const row = await prisma.agentRole.findUnique({ where: { id } })
        return row ? toRecord(row) : null
      },
    },
  }
}
