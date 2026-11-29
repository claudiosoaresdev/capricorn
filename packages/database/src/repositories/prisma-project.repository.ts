import {
  PERMISSION_LEVELS,
  type PermissionAction,
  type PermissionLevel,
} from '@capricorn/agents'

import type { AgentAction, PrismaClient, Rank } from '../generated/client.ts'
import { toPrismaEnum } from './enum-mapping.ts'
import { INTERACTIVE_TRANSACTION } from './transaction-options.ts'

export type ProjectRecord = {
  id: string
  companyId: string
  name: string
  createdAt: Date
}

export type NewProject = {
  id?: string
  companyId: string
  name: string
  createdAt?: Date
  /** Quando vem, a pessoa já entra como membro do projeto. */
  membershipId?: string
}

export type RankRestrictionInput = {
  rank: Rank
  allowedActions: AgentAction[]
  deniedActions: AgentAction[]
  approvalActions: AgentAction[]
}

/** A política de um rank no projeto: o que libera, o que não pode de vez e o que pede "Sua vez". */
export type RankPolicy = RankRestrictionInput

export type OpenedProjectInput = {
  id: string
  companyId: string
  name: string
  createdAt: Date
  membershipId: string
  runnerId: string
  path: string
  restrictions: RankRestrictionInput[]
}

export type ProjectListRow = {
  id: string
  name: string
  path: string | null
  runnerId: string | null
  runnerLastSeenAt: Date | null
  runningRuns: number
  pendingApprovals: number
}

export interface ProjectRepository {
  create(project: NewProject): Promise<ProjectRecord>
  /** Os projetos existentes entre `ids` (os que não existem ficam de fora), sem ordem garantida. */
  findManyByIds(ids: readonly string[]): Promise<ProjectRecord[]>
  /**
   * Abre uma pasta como projeto, tudo numa transação: o projeto, o membro, a ligação com o runner
   * e as restrições por rank.
   */
  createOpened(input: OpenedProjectInput): Promise<{ id: string; name: string }>
  /** As restrições por rank do projeto (as 5 linhas de um projeto aberto; vazio se não há). */
  findRankPolicies(projectId: string): Promise<RankPolicy[]>
  /**
   * Grava uma célula da matriz (rank × ação) numa transação: cria a linha do rank se não houver,
   * tira a ação das três listas e a põe na do `level`. `previous` é o nível em que ela estava
   * (`null` se a linha não existia ou a ação não estava em nenhuma lista).
   */
  setRankCell(input: {
    projectId: string
    rank: Rank
    action: PermissionAction
    level: PermissionLevel
  }): Promise<{ previous: PermissionLevel | null }>
  /** Projetos da empresa por nome; `projectIds` limita aos da lista (`'all'` = todos). */
  listForCompany(
    companyId: string,
    projectIds: readonly string[] | 'all',
  ): Promise<ProjectListRow[]>
}

export type PrismaProjectRepositories = {
  projects: ProjectRepository
}

const PROJECT_FIELDS = {
  id: true,
  companyId: true,
  name: true,
  createdAt: true,
} as const

export function createPrismaProjectRepositories(
  prisma: PrismaClient,
): PrismaProjectRepositories {
  return {
    projects: {
      async create({ membershipId, ...project }) {
        return prisma.project.create({
          data: {
            ...project,
            ...(membershipId && {
              members: { create: { membershipId } },
            }),
          },
          select: PROJECT_FIELDS,
        })
      },
      async findManyByIds(ids) {
        return prisma.project.findMany({
          where: { id: { in: [...ids] } },
          select: PROJECT_FIELDS,
        })
      },
      async createOpened(input) {
        const { runnerId, path, restrictions, membershipId, ...project } = input
        return prisma.project.create({
          data: {
            ...project,
            members: { create: { membershipId } },
            runner: { create: { runnerId, path } },
            rankRestrictions: { create: restrictions },
          },
          select: { id: true, name: true },
        })
      },
      async findRankPolicies(projectId) {
        return prisma.projectRankRestriction.findMany({
          where: { projectId },
          select: {
            rank: true,
            allowedActions: true,
            deniedActions: true,
            approvalActions: true,
          },
        })
      },
      async setRankCell({ projectId, rank, action, level }) {
        return prisma.$transaction(async (tx) => {
          const where = { projectId_rank: { projectId, rank } }
          await tx.projectRankRestriction.upsert({
            where,
            create: { projectId, rank },
            update: {},
          })
          // trava a linha: duas edições da mesma célula não se atropelam
          await tx.$queryRaw`SELECT 1 FROM "ProjectRankRestriction" WHERE "projectId" = ${projectId} AND "rank" = ${rank}::"Rank" FOR UPDATE`
          const row = await tx.projectRankRestriction.findUniqueOrThrow({
            where,
            select: {
              allowedActions: true,
              approvalActions: true,
              deniedActions: true,
            },
          })
          const current = toPrismaEnum(action)
          const lists: Record<PermissionLevel, AgentAction[]> = {
            allow: row.allowedActions,
            ask: row.approvalActions,
            deny: row.deniedActions,
          }
          const previous =
            PERMISSION_LEVELS.find((l) => lists[l].includes(current)) ?? null
          const next: Record<PermissionLevel, AgentAction[]> = {
            allow: lists.allow.filter((a) => a !== current),
            ask: lists.ask.filter((a) => a !== current),
            deny: lists.deny.filter((a) => a !== current),
          }
          next[level].push(current)
          await tx.projectRankRestriction.update({
            where,
            data: {
              allowedActions: next.allow,
              approvalActions: next.ask,
              deniedActions: next.deny,
            },
          })
          return { previous }
        }, INTERACTIVE_TRANSACTION)
      },
      async listForCompany(companyId, projectIds) {
        const rows = await prisma.project.findMany({
          where: {
            companyId,
            ...(projectIds !== 'all' && { id: { in: [...projectIds] } }),
          },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            name: true,
            runner: {
              select: {
                path: true,
                runnerId: true,
                runner: { select: { lastSeenAt: true } },
              },
            },
            _count: {
              select: {
                runs: { where: { status: { in: ['QUEUED', 'RUNNING'] } } },
                approvals: { where: { status: 'PENDING' } },
              },
            },
          },
        })
        return rows.map(({ id, name, runner, _count }) => ({
          id,
          name,
          path: runner?.path ?? null,
          runnerId: runner?.runnerId ?? null,
          runnerLastSeenAt: runner?.runner.lastSeenAt ?? null,
          runningRuns: _count.runs,
          pendingApprovals: _count.approvals,
        }))
      },
    },
  }
}
