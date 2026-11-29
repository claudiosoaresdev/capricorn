import type { AgentAction, Prisma, Rank } from '../generated/client.ts'

export type NewPermissionException = {
  id?: string
  agentId: string
  projectId: string
  action: AgentAction
  grantedById: string
  grantedAtRank: Rank
  createdAt?: Date
}

export type PermissionExceptionRecord = {
  id: string
  agentId: string
  projectId: string
  action: AgentAction
  grantedById: string
  grantedAtRank: Rank
  createdAt: Date
}

/** Exceção com os nomes para a tela: o agente (e o rank de hoje) e quem concedeu. */
export type PermissionExceptionView = PermissionExceptionRecord & {
  agentName: string
  agentRank: Rank
  grantedByName: string
}

export type RevokedPermissionExceptionView = PermissionExceptionView & {
  revokedAt: Date
  revokedById: string | null
  revokedReason: string | null
}

export interface PermissionExceptionRepository {
  create(input: NewPermissionException): Promise<PermissionExceptionRecord>
  /** As exceções que valem hoje (não revogadas) do agente no projeto. */
  listActive(
    agentId: string,
    projectId: string,
  ): Promise<PermissionExceptionRecord[]>
  listActiveForProject(projectId: string): Promise<PermissionExceptionView[]>
  /** As revogadas a partir de `since`, da mais recente para a mais antiga. */
  listRevokedForProject(
    projectId: string,
    since: Date,
  ): Promise<RevokedPermissionExceptionView[]>
  /** Revoga só se for do projeto e ainda estiver ativa; `false` se não houve o que revogar. */
  revoke(
    id: string,
    projectId: string,
    by: string,
    reason: 'manual' | 'rank_dropped',
    at: Date,
  ): Promise<boolean>
}

export type PrismaPermissionExceptionRepositories = {
  permissionExceptions: PermissionExceptionRepository
}

const RECORD_FIELDS = {
  id: true,
  agentId: true,
  projectId: true,
  action: true,
  grantedById: true,
  grantedAtRank: true,
  createdAt: true,
} as const

const VIEW_FIELDS = {
  ...RECORD_FIELDS,
  agent: { select: { name: true, rank: true } },
} as const

export function createPrismaPermissionExceptionRepositories(
  prisma: Prisma.TransactionClient,
): PrismaPermissionExceptionRepositories {
  /** Nome de quem concedeu; sem a pessoa, vale o id. */
  async function grantorNames(ids: readonly string[]) {
    const users = await prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, name: true },
    })
    return new Map(users.map((u) => [u.id, u.name]))
  }

  return {
    permissionExceptions: {
      async create({ id, ...data }) {
        return prisma.agentPermissionException.create({
          data: { ...(id && { id }), ...data },
          select: RECORD_FIELDS,
        })
      },
      async listActive(agentId, projectId) {
        return prisma.agentPermissionException.findMany({
          where: { agentId, projectId, revokedAt: null },
          select: RECORD_FIELDS,
          orderBy: { createdAt: 'asc' },
        })
      },
      async listActiveForProject(projectId) {
        const rows = await prisma.agentPermissionException.findMany({
          where: { projectId, revokedAt: null },
          select: VIEW_FIELDS,
          orderBy: { createdAt: 'asc' },
        })
        const names = await grantorNames(rows.map((r) => r.grantedById))
        return rows.map(({ agent, ...row }) => ({
          ...row,
          agentName: agent.name,
          agentRank: agent.rank,
          grantedByName: names.get(row.grantedById) ?? row.grantedById,
        }))
      },
      async listRevokedForProject(projectId, since) {
        const rows = await prisma.agentPermissionException.findMany({
          where: { projectId, revokedAt: { gte: since } },
          select: {
            ...VIEW_FIELDS,
            revokedAt: true,
            revokedById: true,
            revokedReason: true,
          },
          orderBy: { revokedAt: 'desc' },
        })
        const names = await grantorNames(rows.map((r) => r.grantedById))
        return rows.map(({ agent, revokedAt, ...row }) => ({
          ...row,
          revokedAt: revokedAt as Date,
          agentName: agent.name,
          agentRank: agent.rank,
          grantedByName: names.get(row.grantedById) ?? row.grantedById,
        }))
      },
      async revoke(id, projectId, by, reason, at) {
        const { count } = await prisma.agentPermissionException.updateMany({
          where: { id, projectId, revokedAt: null },
          data: { revokedAt: at, revokedById: by, revokedReason: reason },
        })
        return count === 1
      },
    },
  }
}
