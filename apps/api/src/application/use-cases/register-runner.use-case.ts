import type { RunnerEvent } from '@capricorn/agents'
import { type CloudCommand, cloudCommandSchema } from '@capricorn/agents'
import {
  type AuditLog,
  AuthError,
  type MembershipRepository,
} from '@capricorn/auth'
import type {
  CloudCommandRepository,
  ProjectRepository,
  ProjectRunnerRepository,
  RunnerRepository,
} from '@capricorn/database'

import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'

export type RunnerHello = Extract<
  RunnerEvent,
  { type: 'runner.hello' }
>['payload']

export interface RegisterRunnerDeps {
  readonly projects: Pick<ProjectRepository, 'findManyByIds'>
  readonly runners: Pick<RunnerRepository, 'upsert' | 'markSeen'>
  readonly projectRunners: Pick<ProjectRunnerRepository, 'upsertMany'>
  readonly cloudCommands: Pick<
    CloudCommandRepository,
    'listPending' | 'retarget'
  >
  readonly memberships: Pick<
    MembershipRepository,
    'findByUserAndCompany' | 'listForUser'
  >
  readonly audit: AuditLog
  readonly clock: ClockPort
  readonly ids: IdGeneratorPort
}

type IgnoredReason = 'not_found' | 'not_owner_or_admin'

/**
 * `runner.hello` de uma sessão DESKTOP: grava o runner (um por sessão) e passa para ele os
 * projetos que a pessoa pode ligar — os de empresas em que ela é Dono ou Admin. Os outros
 * (sem permissão ou inexistentes) ficam de fora e vão para o Histórico. Os comandos sem `ack`
 * desses projetos que estavam na fila de outro runner (ex.: a sessão anterior do mesmo
 * computador) passam para este. O gateway lê `pendingCommands` só depois de registrar a conexão
 * no `RunHub`, para nenhum comando enfileirado nesse meio-tempo ficar parado.
 */
export class RegisterRunner {
  constructor(private readonly deps: RegisterRunnerDeps) {}

  async execute(input: {
    userId: string
    sessionId: string
    deviceName: string
    hello: RunnerHello
  }): Promise<{ runnerId: string }> {
    const { userId, hello } = input
    const found = new Map(
      (
        await this.deps.projects.findManyByIds(
          hello.projects.map((p) => p.projectId),
        )
      ).map((project) => [project.id, project]),
    )
    const canAttach = new Map<string, boolean>()
    const allowed: { projectId: string; path: string; companyId: string }[] = []
    const ignored: {
      projectId: string
      companyId?: string
      reason: IgnoredReason
    }[] = []
    for (const { projectId, path } of hello.projects) {
      const project = found.get(projectId)
      if (!project) {
        ignored.push({ projectId, reason: 'not_found' })
        continue
      }
      const { companyId } = project
      if (!canAttach.has(companyId)) {
        canAttach.set(companyId, await this.isOwnerOrAdmin(userId, companyId))
      }
      if (canAttach.get(companyId)) {
        allowed.push({ projectId, path, companyId })
      } else {
        ignored.push({ projectId, companyId, reason: 'not_owner_or_admin' })
      }
    }

    const companyId =
      allowed[0]?.companyId ??
      (await this.deps.memberships.listForUser(userId))[0]?.companyId
    if (companyId === undefined) {
      throw new AuthError(
        'forbidden',
        'Crie ou entre numa empresa antes de ligar o computador.',
      )
    }

    const now = this.deps.clock.now()
    const runner = await this.deps.runners.upsert({
      id: this.deps.ids.next(),
      companyId,
      userId,
      sessionId: input.sessionId,
      name: input.deviceName,
      lastSeenAt: now,
      connectedAt: now,
    })
    await this.deps.projectRunners.upsertMany(
      runner.id,
      allowed.map(({ projectId, path }) => ({ projectId, path })),
    )
    await this.deps.cloudCommands.retarget(
      runner.id,
      allowed.map(({ projectId }) => projectId),
    )
    for (const item of ignored) {
      await this.deps.audit.record({
        ...(item.companyId !== undefined && { companyId: item.companyId }),
        actorType: 'person',
        actorId: userId,
        action: 'runner.project_ignored',
        subjectType: 'Project',
        subjectId: item.projectId,
        outcome: 'denied',
        metadata: { runnerId: runner.id, reason: item.reason },
      })
    }

    return { runnerId: runner.id }
  }

  /** Comandos do runner ainda sem `ack`, do mais antigo ao mais novo (inválidos ficam de fora). */
  async pendingCommands(runnerId: string): Promise<CloudCommand[]> {
    return (await this.deps.cloudCommands.listPending(runnerId))
      .map(({ id, type, payload }) =>
        cloudCommandSchema.safeParse({ id, type, payload }),
      )
      .flatMap((parsed) => (parsed.success ? [parsed.data] : []))
  }

  /** O runner caiu: guarda quando foi visto por último. */
  async disconnect(runnerId: string): Promise<void> {
    await this.deps.runners.markSeen(runnerId, this.deps.clock.now())
  }

  private async isOwnerOrAdmin(
    userId: string,
    companyId: string,
  ): Promise<boolean> {
    const membership = await this.deps.memberships.findByUserAndCompany(
      userId,
      companyId,
    )
    return membership?.role === 'owner' || membership?.role === 'admin'
  }
}
