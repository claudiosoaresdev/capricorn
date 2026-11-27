import type { PrismaClient } from '../generated/client.ts'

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
}

export interface ProjectRepository {
  create(project: NewProject): Promise<ProjectRecord>
  /** Os projetos existentes entre `ids` (os que não existem ficam de fora), sem ordem garantida. */
  findManyByIds(ids: readonly string[]): Promise<ProjectRecord[]>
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
      async create(project) {
        return prisma.project.create({
          data: project,
          select: PROJECT_FIELDS,
        })
      },
      async findManyByIds(ids) {
        return prisma.project.findMany({
          where: { id: { in: [...ids] } },
          select: PROJECT_FIELDS,
        })
      },
    },
  }
}
