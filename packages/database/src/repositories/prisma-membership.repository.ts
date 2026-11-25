import type { Membership, MembershipRepository } from '@capricorn/auth'
import { normalizeEmail } from '@capricorn/auth'

import type {
  Membership as MembershipRow,
  Prisma,
  PrismaClient,
} from '../generated/client.ts'
import { fromPrismaEnum, toPrismaEnum } from './enum-mapping.ts'
import { INTERACTIVE_TRANSACTION } from './transaction-options.ts'

/** Lê o vínculo junto com os ids dos projetos dele. */
const MEMBERSHIP_WITH_PROJECTS = {
  projects: { select: { projectId: true }, orderBy: { projectId: 'asc' } },
} satisfies Prisma.MembershipInclude

type MembershipWithProjects = MembershipRow & {
  projects: { projectId: string }[]
}

function toMembership(row: MembershipWithProjects): Membership {
  return {
    id: row.id,
    userId: row.userId,
    companyId: row.companyId,
    role: fromPrismaEnum(row.role),
    projectIds: row.projects.map(({ projectId }) => projectId),
  }
}

/** Dados de criação do vínculo com os projetos (usado também na criação da empresa). */
export function membershipCreateData(
  membership: Membership,
): Prisma.MembershipUncheckedCreateInput {
  return {
    id: membership.id,
    userId: membership.userId,
    companyId: membership.companyId,
    role: toPrismaEnum(membership.role),
    projects: {
      create: membership.projectIds.map((projectId) => ({ projectId })),
    },
  }
}

/**
 * Trava (`FOR UPDATE`, em ordem de id) os vínculos Dono da empresa do vínculo `id` e
 * devolve os ids deles; `null` se o vínculo não existe. Quem chega depois espera o
 * commit e relê os Donos já com a mudança do outro.
 */
async function lockCompanyOwners(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<string[] | null> {
  const target = await tx.membership.findUnique({
    where: { id },
    select: { companyId: true },
  })
  if (!target) return null
  const owners = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Membership"
    WHERE "companyId" = ${target.companyId} AND "role" = 'OWNER'
    ORDER BY "id"
    FOR UPDATE`
  return owners.map((owner) => owner.id)
}

function isOnlyOwner(ownerIds: string[], id: string): boolean {
  return ownerIds.length === 1 && ownerIds[0] === id
}

export class PrismaMembershipRepository implements MembershipRepository {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async findById(id: string): Promise<Membership | null> {
    const row = await this.prisma.membership.findUnique({
      where: { id },
      include: MEMBERSHIP_WITH_PROJECTS,
    })
    return row ? toMembership(row) : null
  }

  async findByUserAndCompany(
    userId: string,
    companyId: string,
  ): Promise<Membership | null> {
    const row = await this.prisma.membership.findUnique({
      where: { userId_companyId: { userId, companyId } },
      include: MEMBERSHIP_WITH_PROJECTS,
    })
    return row ? toMembership(row) : null
  }

  async findByEmailAndCompany(
    email: string,
    companyId: string,
  ): Promise<Membership | null> {
    const row = await this.prisma.membership.findFirst({
      where: { companyId, user: { email: normalizeEmail(email) } },
      include: MEMBERSHIP_WITH_PROJECTS,
    })
    return row ? toMembership(row) : null
  }

  async listForUser(userId: string): Promise<Membership[]> {
    const rows = await this.prisma.membership.findMany({
      where: { userId },
      include: MEMBERSHIP_WITH_PROJECTS,
      orderBy: { createdAt: 'asc' },
    })
    return rows.map(toMembership)
  }

  async listByCompany(companyId: string): Promise<Membership[]> {
    const rows = await this.prisma.membership.findMany({
      where: { companyId },
      include: MEMBERSHIP_WITH_PROJECTS,
      orderBy: { createdAt: 'asc' },
    })
    return rows.map(toMembership)
  }

  async create(membership: Membership): Promise<void> {
    await this.prisma.membership.create({
      data: membershipCreateData(membership),
    })
  }

  async updateRole(id: string, role: Membership['role']): Promise<void> {
    await this.prisma.membership.updateMany({
      where: { id },
      data: { role: toPrismaEnum(role) },
    })
  }

  /** Os vínculos com projetos caem junto (`onDelete: Cascade`). */
  async remove(id: string): Promise<void> {
    await this.prisma.membership.deleteMany({ where: { id } })
  }

  updateRoleUnlessLastOwner(
    id: string,
    role: Membership['role'],
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const owners = await lockCompanyOwners(tx, id)
      if (owners === null) return true
      if (role !== 'owner' && isOnlyOwner(owners, id)) return false
      // `*Many`: se o vínculo sumiu entre a leitura e a escrita, não há o que fazer.
      await tx.membership.updateMany({
        where: { id },
        data: { role: toPrismaEnum(role) },
      })
      return true
    }, INTERACTIVE_TRANSACTION)
  }

  removeUnlessLastOwner(id: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const owners = await lockCompanyOwners(tx, id)
      if (owners === null) return true
      if (isOnlyOwner(owners, id)) return false
      await tx.membership.deleteMany({ where: { id } })
      return true
    }, INTERACTIVE_TRANSACTION)
  }

  countOwners(companyId: string): Promise<number> {
    return this.prisma.membership.count({
      where: { companyId, role: 'OWNER' },
    })
  }
}
