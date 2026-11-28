import type { Prisma, PrismaClient } from '../generated/client.ts'

export type RunnerRecord = {
  id: string
  companyId: string
  userId: string
  sessionId: string
  name: string
  lastSeenAt: Date
  connectedAt: Date | null
}

export type ProjectRunnerRecord = {
  projectId: string
  runnerId: string
  path: string
}

export type CloudCommandRecord = {
  id: string
  runnerId: string
  type: string
  payload: unknown
  createdAt: Date
}

export type NewCloudCommand = {
  id: string
  runnerId: string
  type: string
  payload: Prisma.InputJsonValue
  createdAt?: Date
}

export interface RunnerRepository {
  /** Um runner por sessão desktop: reconectar a mesma sessão atualiza o runner existente. */
  upsert(runner: RunnerRecord): Promise<RunnerRecord>
  markSeen(id: string, at: Date, connectedAt?: Date): Promise<void>
  /**
   * Runners da pessoa, do visto há menos tempo para o mais antigo (`lastSeenAt desc`).
   * Não filtra por empresa: `Runner.companyId` é só a empresa principal e um runner atende
   * todas as empresas da pessoa. Quem decide quais estão ligados é o chamador (o `RunHub`).
   */
  findLatestByUser(userId: string): Promise<RunnerRecord[]>
}

export interface ProjectRunnerRepository {
  /** Cada projeto tem um runner só: um projeto já ligado a outro runner passa para este. */
  upsertMany(
    runnerId: string,
    items: { projectId: string; path: string }[],
  ): Promise<void>
  findByProject(projectId: string): Promise<ProjectRunnerRecord | null>
  /** O projeto ligado a este runner nesta pasta (caminho exato). */
  findByRunnerAndPath(
    runnerId: string,
    path: string,
  ): Promise<ProjectRunnerRecord | null>
  listByRunner(runnerId: string): Promise<ProjectRunnerRecord[]>
  /** Desliga o projeto do runner; sem ligação, não faz nada. */
  deleteByProject(projectId: string): Promise<void>
}

export interface CloudCommandRepository {
  enqueue(command: NewCloudCommand): Promise<void>
  /** Comandos sem `ack`, do mais antigo para o mais novo. */
  listPending(runnerId: string): Promise<CloudCommandRecord[]>
  /** Só confirma comandos de `runnerId`: um runner não confirma o comando de outro. */
  ack(runnerId: string, id: string, at: Date): Promise<void>
  /**
   * Passa para `runnerId` os comandos sem `ack` que tratam dos projetos `projectIds` (o
   * `chat.message` pelo `projectId`, o `run.cancel` pelo projeto da execução), vindos de outros
   * runners (ex.: a sessão anterior do mesmo computador). Devolve quantos mudaram.
   */
  retarget(runnerId: string, projectIds: readonly string[]): Promise<number>
}

export type PrismaCloudCommandRepository = {
  cloudCommands: CloudCommandRepository
}

export type PrismaRunnerRepositories = PrismaCloudCommandRepository & {
  runners: RunnerRepository
  projectRunners: ProjectRunnerRepository
}

export function createPrismaRunnerRepositories(
  prisma: PrismaClient,
): PrismaRunnerRepositories {
  return {
    runners: {
      async upsert(runner) {
        const { id: _id, sessionId, ...fields } = runner
        const row = await prisma.runner.upsert({
          where: { sessionId },
          create: runner,
          update: fields,
        })
        return row
      },
      async markSeen(id, at, connectedAt) {
        await prisma.runner.update({
          where: { id },
          data: { lastSeenAt: at, ...(connectedAt && { connectedAt }) },
        })
      },
      async findLatestByUser(userId) {
        return prisma.runner.findMany({
          where: { userId },
          orderBy: { lastSeenAt: 'desc' },
        })
      },
    },
    projectRunners: {
      async upsertMany(runnerId, items) {
        await prisma.$transaction(
          items.map(({ projectId, path }) =>
            prisma.projectRunner.upsert({
              where: { projectId },
              create: { projectId, runnerId, path },
              update: { runnerId, path },
            }),
          ),
        )
      },
      async findByProject(projectId) {
        return prisma.projectRunner.findUnique({ where: { projectId } })
      },
      async findByRunnerAndPath(runnerId, path) {
        return prisma.projectRunner.findFirst({ where: { runnerId, path } })
      },
      async listByRunner(runnerId) {
        return prisma.projectRunner.findMany({ where: { runnerId } })
      },
      async deleteByProject(projectId) {
        await prisma.projectRunner.deleteMany({ where: { projectId } })
      },
    },
    ...createPrismaCloudCommandRepository(prisma),
  }
}

/** A fila de comandos aceita o cliente de uma transação: enfileirar entra junto com o resto. */
export function createPrismaCloudCommandRepository(
  prisma: Prisma.TransactionClient,
): PrismaCloudCommandRepository {
  return {
    cloudCommands: {
      async enqueue(command) {
        await prisma.cloudCommand.create({ data: command })
      },
      async listPending(runnerId) {
        const rows = await prisma.cloudCommand.findMany({
          where: { runnerId, ackedAt: null },
          orderBy: { createdAt: 'asc' },
        })
        return rows.map(({ ackedAt: _ackedAt, ...command }) => command)
      },
      async retarget(runnerId, projectIds) {
        if (projectIds.length === 0) return 0
        const ids = [...projectIds]
        return prisma.$executeRaw`
          UPDATE "CloudCommand" SET "runnerId" = ${runnerId}
          WHERE "ackedAt" IS NULL AND "runnerId" <> ${runnerId} AND (
            "payload"->>'projectId' = ANY(${ids}::text[])
            OR "payload"->>'runId' IN (
              SELECT "id" FROM "Run" WHERE "projectId" = ANY(${ids}::text[])
            )
          )`
      },
      async ack(runnerId, id, at) {
        await prisma.cloudCommand.updateMany({
          where: { id, runnerId, ackedAt: null },
          data: { ackedAt: at },
        })
      },
    },
  }
}
