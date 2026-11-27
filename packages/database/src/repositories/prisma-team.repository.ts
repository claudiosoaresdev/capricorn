import type { Sector } from '@capricorn/agents'

import type { Prisma } from '../generated/client.ts'
import { fromPrismaEnum } from './enum-mapping.ts'
import type { AgentRankName } from './prisma-agent.repository.ts'

export type TeamTreeAgent = {
  id: string
  name: string
  rank: AgentRankName
  iconFace: number | null
  iconScheme: 'a' | 'b' | null
  roleId: string | null
  hiredAt: Date
}

export type TeamTreeSquad = {
  id: string
  name: string
  createdAt: Date
  agents: TeamTreeAgent[]
}

export type TeamTree = {
  id: string
  sector: Sector
  createdAt: Date
  squads: TeamTreeSquad[]
}

export interface TeamRepository {
  /** Equipes → squads → agentes da empresa, cada nível do mais antigo para o mais novo. */
  listTree(companyId: string): Promise<TeamTree[]>
}

export type PrismaTeamRepository = {
  teams: TeamRepository
}

export function createPrismaTeamRepository(
  prisma: Prisma.TransactionClient,
): PrismaTeamRepository {
  return {
    teams: {
      async listTree(companyId) {
        const rows = await prisma.team.findMany({
          where: { companyId },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            sector: true,
            createdAt: true,
            squads: {
              orderBy: { createdAt: 'asc' },
              select: {
                id: true,
                name: true,
                createdAt: true,
                agents: {
                  orderBy: { hiredAt: 'asc' },
                  select: {
                    id: true,
                    name: true,
                    rank: true,
                    iconFace: true,
                    iconScheme: true,
                    roleId: true,
                    hiredAt: true,
                  },
                },
              },
            },
          },
        })
        return rows.map((team) => ({
          ...team,
          sector: team.sector as Sector,
          squads: team.squads.map((squad) => ({
            ...squad,
            agents: squad.agents.map((agent) => ({
              ...agent,
              rank: fromPrismaEnum(agent.rank),
              iconScheme: agent.iconScheme as TeamTreeAgent['iconScheme'],
            })),
          })),
        }))
      },
    },
  }
}
