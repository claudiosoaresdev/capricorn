import { nameKey } from '@capricorn/agents'
import type { Company, CompanyRepository, Membership } from '@capricorn/auth'

import type { PrismaClient } from '../generated/client.ts'
import { membershipCreateData } from './prisma-membership.repository.ts'
import { INTERACTIVE_TRANSACTION } from './transaction-options.ts'

/** A Capri já vem contratada como Diretoria: rank Lenda, travado, sem squad e sem rosto gravado. */
const CAPRI_NAME = 'Capri'
const CAPRI_ROLE_ID = 'board.director'
const CAPRI_MODEL_ID = 'sonnet-5.5'

/** A empresa com o fuso que fecha o mês dos limites de gasto. */
export type CompanyRecord = Company & { timeZone: string }

export class PrismaCompanyRepository implements CompanyRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async findById(id: string): Promise<CompanyRecord | null> {
    const row = await this.prisma.company.findUnique({ where: { id } })
    return row
      ? {
          id: row.id,
          name: row.name,
          createdAt: row.createdAt,
          timeZone: row.timeZone,
        }
      : null
  }

  /** Empresa, vínculo de dono e Capri numa transação: se qualquer passo falha, nada fica gravado. */
  async createWithOwnerAndCapri(input: {
    company: Company
    ownerMembership: Membership
    capriAgentId: string
  }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.company.create({ data: input.company })
      await tx.membership.create({
        data: membershipCreateData(input.ownerMembership),
      })
      await tx.agent.create({
        data: {
          id: input.capriAgentId,
          companyId: input.company.id,
          name: CAPRI_NAME,
          nameKey: nameKey(CAPRI_NAME),
          rank: 'LEGEND',
          rankLocked: true,
          roleId: CAPRI_ROLE_ID,
          sector: 'board',
          modelId: CAPRI_MODEL_ID,
          workModelId: CAPRI_MODEL_ID,
        },
      })
    }, INTERACTIVE_TRANSACTION)
  }

  async findProjectIds(
    companyId: string,
    projectIds: readonly string[],
  ): Promise<string[]> {
    const rows = await this.prisma.project.findMany({
      where: { companyId, id: { in: [...projectIds] } },
      select: { id: true },
    })
    return rows.map(({ id }) => id)
  }
}
