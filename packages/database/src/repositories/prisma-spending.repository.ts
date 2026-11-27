import type { Prisma } from '../generated/client.ts'

export type SpendingLimitRecord = {
  /** `null` = o limite da empresa. */
  squadId: string | null
  amountUsd: number
}

export type TopAgentSpend = {
  agentId: string
  name: string
  iconFace: number | null
  iconScheme: string | null
  spentUsd: number
}

export type SetSpendingLimitInput = {
  companyId: string
  squadId: string | null
  /** `null` apaga o limite. */
  amountUsd: number | null
  userId: string
  now: Date
}

/** Os gastos somam o `costUsd` das execuções com `createdAt` em `[from, to)`. */
export interface SpendingRepository {
  listLimits(companyId: string): Promise<SpendingLimitRecord[]>
  /** Grava (ou apaga, com `amountUsd: null`) o limite e devolve o valor que valia antes. */
  setLimit(
    input: SetSpendingLimitInput,
  ): Promise<{ previousUsd: number | null }>
  sumByCompany(companyId: string, from: Date, to: Date): Promise<number>
  /** Só as execuções que têm squad entram. */
  sumBySquad(
    companyId: string,
    from: Date,
    to: Date,
  ): Promise<Map<string, number>>
  topAgents(
    companyId: string,
    from: Date,
    to: Date,
    limit: number,
  ): Promise<TopAgentSpend[]>
}

export type PrismaSpendingRepositories = { spending: SpendingRepository }

export function createPrismaSpendingRepositories(
  prisma: Prisma.TransactionClient,
): PrismaSpendingRepositories {
  const window = (companyId: string, from: Date, to: Date) => ({
    companyId,
    createdAt: { gte: from, lt: to },
  })
  return {
    spending: {
      async listLimits(companyId) {
        const rows = await prisma.spendingLimit.findMany({
          where: { companyId },
          orderBy: { id: 'asc' },
        })
        return rows.map((r) => ({
          squadId: r.squadId,
          amountUsd: r.amountUsd.toNumber(),
        }))
      },
      async setLimit({ companyId, squadId, amountUsd, userId, now }) {
        const existing = await prisma.spendingLimit.findFirst({
          where: { companyId, squadId },
        })
        const previousUsd = existing?.amountUsd.toNumber() ?? null
        if (amountUsd === null) {
          await prisma.spendingLimit.deleteMany({
            where: { companyId, squadId },
          })
        } else if (existing) {
          await prisma.spendingLimit.update({
            where: { id: existing.id },
            data: { amountUsd, updatedAt: now, updatedByUserId: userId },
          })
        } else {
          await prisma.spendingLimit.create({
            data: {
              companyId,
              squadId,
              amountUsd,
              updatedAt: now,
              updatedByUserId: userId,
            },
          })
        }
        return { previousUsd }
      },
      async sumByCompany(companyId, from, to) {
        const { _sum } = await prisma.run.aggregate({
          where: window(companyId, from, to),
          _sum: { costUsd: true },
        })
        return _sum.costUsd?.toNumber() ?? 0
      },
      async sumBySquad(companyId, from, to) {
        const rows = await prisma.run.groupBy({
          by: ['squadId'],
          where: { ...window(companyId, from, to), squadId: { not: null } },
          _sum: { costUsd: true },
        })
        return new Map(
          rows.map((r) => [r.squadId!, r._sum.costUsd!.toNumber()]),
        )
      },
      async topAgents(companyId, from, to, limit) {
        const rows = await prisma.run.groupBy({
          by: ['agentId'],
          where: window(companyId, from, to),
          _sum: { costUsd: true },
          orderBy: [{ _sum: { costUsd: 'desc' } }, { agentId: 'asc' }],
          take: limit,
        })
        const agents = await prisma.agent.findMany({
          where: { id: { in: rows.map((r) => r.agentId) } },
          select: { id: true, name: true, iconFace: true, iconScheme: true },
        })
        const byId = new Map(agents.map((a) => [a.id, a]))
        return rows.map((r) => {
          const agent = byId.get(r.agentId)!
          return {
            agentId: r.agentId,
            name: agent.name,
            iconFace: agent.iconFace,
            iconScheme: agent.iconScheme,
            spentUsd: r._sum.costUsd!.toNumber(),
          }
        })
      },
    },
  }
}
