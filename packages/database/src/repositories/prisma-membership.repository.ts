import type { Membership, MembershipRepository } from '@capricorn/auth'
import { normalizeEmail } from '@capricorn/auth'
import type { Role } from '@capricorn/authz'

import type {
  Membership as MembershipRow,
  Prisma,
  PrismaClient,
} from '../generated/client.ts'
import { fromPrismaEnum, toPrismaEnum } from './enum-mapping.ts'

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

  async updateRole(id: string, role: Role): Promise<void> {
    await this.prisma.membership.updateMany({
      where: { id },
      data: { role: toPrismaEnum(role) },
    })
  }

  /** Os vínculos com projetos caem junto (`onDelete: Cascade`). */
  async remove(id: string): Promise<void> {
    await this.prisma.membership.deleteMany({ where: { id } })
  }

  countOwners(companyId: string): Promise<number> {
    return this.prisma.membership.count({
      where: { companyId, role: 'OWNER' },
    })
  }
}
