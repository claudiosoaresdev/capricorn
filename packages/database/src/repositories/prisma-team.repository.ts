import type { LeaderMode, Sector } from '@capricorn/agents'

import type { Prisma, PrismaClient } from '../generated/client.ts'
import { fromPrismaEnum } from './enum-mapping.ts'
import {
  type AgentRankName,
  SquadNameTakenError,
} from './prisma-agent.repository.ts'
import { INTERACTIVE_TRANSACTION } from './transaction-options.ts'
import { isUniqueViolation } from './unique-violation.ts'

const TEAM_SECTOR_UNIQUE = 'Team_companyId_sector_key'
const SQUAD_NAME_UNIQUE = 'Squad_companyId_name_key'

/** Já existe a equipe desse setor na empresa. */
export class TeamExistsError extends Error {
  constructor() {
    super('Já existe uma equipe desse setor na empresa.')
    this.name = 'TeamExistsError'
  }
}

export type TeamTreeAgent = {
  id: string
  name: string
  rank: AgentRankName
  iconFace: number | null
  iconScheme: 'a' | 'b' | null
  roleId: string | null
  hiredAt: Date
  /** Execuções na fila ou rodando. */
  activeRuns: number
  /** O agente já teve alguma execução. */
  hasRuns: boolean
}

export type TeamTreePerson = { userId: string; name: string }

export type TeamTreeSquad = {
  id: string
  name: string
  createdAt: Date
  leaderMode: LeaderMode
  leaderId: string | null
  leaderSetBy: TeamTreePerson | null
  /** `null` = a Capri/sistema. */
  createdBy: TeamTreePerson | null
  agents: TeamTreeAgent[]
}

export type TeamTree = {
  id: string
  sector: Sector
  createdAt: Date
  squads: TeamTreeSquad[]
}

export type SquadRecord = {
  id: string
  companyId: string
  teamId: string
  name: string
  leaderMode: LeaderMode
  leaderId: string | null
}

export interface TeamRepository {
  /** Equipes → squads → agentes da empresa, cada nível do mais antigo para o mais novo. */
  listTree(companyId: string): Promise<TeamTree[]>
  /** Cria a equipe do setor; já existindo → `TeamExistsError`. */
  createTeam(input: {
    companyId: string
    sector: Sector
  }): Promise<{ id: string }>
  /**
   * Cria o squad numa transação: nome em uso → `SquadNameTakenError`; muda o squad dos membros
   * (o squad de origem que tinha um deles como líder manual volta ao automático) e, com limite,
   * grava o limite mensal do squad. Em qualquer erro nada fica gravado.
   */
  createSquad(input: {
    companyId: string
    teamId: string
    name: string
    memberIds: readonly string[]
    createdByUserId: string
    monthlyLimitUsd: number | null
  }): Promise<{ id: string }>
  findSquad(id: string): Promise<SquadRecord | null>
  /** A Capri da empresa (função `board.director`); ela não fica em squad nenhum. */
  findCapri(companyId: string): Promise<TeamTreeAgent | null>
  /** Grava o líder; `mode: 'auto'` limpa o `leaderId`. */
  setLeader(input: {
    squadId: string
    mode: LeaderMode
    leaderId: string | null
    setByUserId: string
  }): Promise<void>
  /** Muda o agente de squad; o líder manual que saiu volta ao automático no squad de origem. */
  moveAgent(input: {
    agentId: string
    squadId: string
  }): Promise<{ fromSquadId: string | null }>
}

export type PrismaTeamRepository = {
  teams: TeamRepository
}

const ACTIVE_RUN_STATUSES = ['QUEUED', 'RUNNING'] as const

const CAPRI_ROLE_ID = 'board.director'

const AGENT_SELECT = {
  id: true,
  name: true,
  rank: true,
  iconFace: true,
  iconScheme: true,
  roleId: true,
  hiredAt: true,
  runs: { take: 1, select: { id: true } },
  _count: {
    select: {
      runs: { where: { status: { in: [...ACTIVE_RUN_STATUSES] } } },
    },
  },
} satisfies Prisma.AgentSelect

type AgentRow = Prisma.AgentGetPayload<{ select: typeof AGENT_SELECT }>

const toTreeAgent = ({ runs, _count, ...agent }: AgentRow): TeamTreeAgent => ({
  ...agent,
  rank: fromPrismaEnum(agent.rank),
  iconScheme: agent.iconScheme as TeamTreeAgent['iconScheme'],
  activeRuns: _count.runs,
  hasRuns: runs.length > 0,
})

const toPerson = (
  user: { id: string; name: string } | null,
): TeamTreePerson | null => (user ? { userId: user.id, name: user.name } : null)

export function createPrismaTeamRepository(
  prisma: PrismaClient,
): PrismaTeamRepository {
  return {
    teams: {
      async createTeam({ companyId, sector }) {
        try {
          const team = await prisma.team.create({
            data: { companyId, sector },
            select: { id: true },
          })
          return { id: team.id }
        } catch (cause) {
          throw isUniqueViolation(cause, TEAM_SECTOR_UNIQUE)
            ? new TeamExistsError()
            : cause
        }
      },
      async createSquad(input) {
        const memberIds = [...input.memberIds]
        try {
          return await prisma.$transaction(async (tx) => {
            const squad = await tx.squad.create({
              data: {
                companyId: input.companyId,
                teamId: input.teamId,
                name: input.name,
                createdByUserId: input.createdByUserId,
              },
              select: { id: true },
            })
            await tx.agent.updateMany({
              where: { id: { in: memberIds } },
              data: { squadId: squad.id },
            })
            await tx.squad.updateMany({
              where: { leaderMode: 'MANUAL', leaderId: { in: memberIds } },
              data: {
                leaderMode: 'AUTO',
                leaderId: null,
                leaderSetByUserId: null,
              },
            })
            if (input.monthlyLimitUsd !== null) {
              await tx.spendingLimit.create({
                data: {
                  companyId: input.companyId,
                  squadId: squad.id,
                  amountUsd: input.monthlyLimitUsd,
                  updatedAt: new Date(),
                  updatedByUserId: input.createdByUserId,
                },
              })
            }
            return { id: squad.id }
          }, INTERACTIVE_TRANSACTION)
        } catch (cause) {
          throw isUniqueViolation(cause, SQUAD_NAME_UNIQUE)
            ? new SquadNameTakenError()
            : cause
        }
      },
      async findSquad(id) {
        const row = await prisma.squad.findUnique({
          where: { id },
          select: {
            id: true,
            companyId: true,
            teamId: true,
            name: true,
            leaderMode: true,
            leaderId: true,
          },
        })
        return row && { ...row, leaderMode: fromPrismaEnum(row.leaderMode) }
      },
      async findCapri(companyId) {
        const row = await prisma.agent.findFirst({
          where: { companyId, roleId: CAPRI_ROLE_ID },
          select: AGENT_SELECT,
        })
        return row && toTreeAgent(row)
      },
      async setLeader({ squadId, mode, leaderId, setByUserId }) {
        await prisma.squad.update({
          where: { id: squadId },
          data: {
            leaderMode: mode === 'manual' ? 'MANUAL' : 'AUTO',
            leaderId: mode === 'manual' ? leaderId : null,
            leaderSetByUserId: setByUserId,
          },
        })
      },
      async moveAgent({ agentId, squadId }) {
        return prisma.$transaction(async (tx) => {
          const agent = await tx.agent.findUniqueOrThrow({
            where: { id: agentId },
            select: { squadId: true },
          })
          await tx.agent.update({ where: { id: agentId }, data: { squadId } })
          if (agent.squadId !== null && agent.squadId !== squadId) {
            await tx.squad.updateMany({
              where: {
                id: agent.squadId,
                leaderMode: 'MANUAL',
                leaderId: agentId,
              },
              data: {
                leaderMode: 'AUTO',
                leaderId: null,
                leaderSetByUserId: null,
              },
            })
          }
          return { fromSquadId: agent.squadId }
        }, INTERACTIVE_TRANSACTION)
      },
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
                leaderMode: true,
                leaderId: true,
                leaderSetBy: { select: { id: true, name: true } },
                createdBy: { select: { id: true, name: true } },
                agents: {
                  orderBy: { hiredAt: 'asc' },
                  select: AGENT_SELECT,
                },
              },
            },
          },
        })
        return rows.map((team) => ({
          ...team,
          sector: team.sector as Sector,
          squads: team.squads.map(
            ({ leaderSetBy, createdBy, agents, ...squad }) => ({
              ...squad,
              leaderMode: fromPrismaEnum(squad.leaderMode),
              leaderSetBy: toPerson(leaderSetBy),
              createdBy: toPerson(createdBy),
              agents: agents.map(toTreeAgent),
            }),
          ),
        }))
      },
    },
  }
}
