import {
  PERMISSION_ACTIONS,
  type PermissionAction,
  type PermissionLevel,
  type ProjectPermissions,
} from '@capricorn/agents'
import { type AuditLog, AuthError } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import type {
  ProjectRepository,
  ProjectRunnerRepository,
  RankRestrictionInput,
} from '@capricorn/database'

import { ConflictError } from '../errors.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import {
  RUNNER_OFFLINE_MESSAGE,
  sendRunnerRequest,
  type SendRunnerRequestDeps,
} from './create-runner-request.use-case.js'
import {
  findOnlineRunner,
  type OnlineRunnerDeps,
} from './get-my-runner.use-case.js'

export type CreateProjectDeps = SendRunnerRequestDeps &
  OnlineRunnerDeps & {
    readonly projects: Pick<
      ProjectRepository,
      'create' | 'createOpened' | 'findManyByIds'
    >
    readonly projectRunners: Pick<
      ProjectRunnerRepository,
      'findByRunnerAndPath' | 'deleteByProject'
    >
    readonly audit: AuditLog
    readonly clock: ClockPort
    readonly ids: IdGeneratorPort
  }

export interface CreateProjectInput {
  readonly ability: PersonAbility
  readonly userId: string
  /** Vínculo de quem cria com a empresa: entra como membro do projeto. */
  readonly membershipId: string
  readonly companyId: string
  readonly name: string
  /** Pasta do computador da pessoa e a matriz de permissões (janela "Abrir projeto"). */
  readonly open?: { path: string; permissions: ProjectPermissions }
}

export type CreatedProject = {
  id: string
  name: string
  /** O pedido `link` ao runner (a web acompanha); `null` sem pasta. */
  linkRequestId: string | null
}

/** Cada ação cai numa lista só: `allow` liberada, `ask` pede o Sua vez, `deny` negada. Uma linha por rank. */
function restrictionsOf(
  permissions: ProjectPermissions,
): RankRestrictionInput[] {
  const withLevel = (
    actions: ProjectPermissions[keyof ProjectPermissions],
    level: PermissionLevel,
  ): PermissionAction[] =>
    PERMISSION_ACTIONS.filter((action) => actions[action] === level)
  return Object.entries(permissions).map(([rank, actions]) => ({
    rank: rank as keyof ProjectPermissions,
    allowedActions: withLevel(actions, 'allow'),
    deniedActions: withLevel(actions, 'deny'),
    approvalActions: withLevel(actions, 'ask'),
  }))
}

/**
 * Cria um projeto na empresa (Dono ou Admin), com quem cria como membro. Sem `open` (CLI), a
 * pasta é ligada depois, pelo `runner.hello`. Com `open`, abre a pasta no runner ligado da pessoa:
 * grava projeto, ligação e restrições juntos e pede ao runner o `project.link`.
 */
export class CreateProject {
  constructor(private readonly deps: CreateProjectDeps) {}

  async execute(input: CreateProjectInput): Promise<CreatedProject> {
    if (!input.ability.can('create', 'Project')) {
      throw new AuthError('forbidden', 'Só Dono ou Admin cria projetos.')
    }
    if (input.open) return this.open(input, input.open)
    const project = await this.deps.projects.create({
      id: this.deps.ids.next(),
      companyId: input.companyId,
      name: input.name,
      createdAt: this.deps.clock.now(),
      membershipId: input.membershipId,
    })
    return { id: project.id, name: project.name, linkRequestId: null }
  }

  private async open(
    input: CreateProjectInput,
    { path, permissions }: NonNullable<CreateProjectInput['open']>,
  ): Promise<CreatedProject> {
    const { userId, companyId } = input
    const runner = await findOnlineRunner(this.deps, userId)
    if (!runner) {
      throw new ConflictError('runner_offline', RUNNER_OFFLINE_MESSAGE)
    }
    await this.assertNotOpened(runner.id, path)

    const project = await this.deps.projects.createOpened({
      id: this.deps.ids.next(),
      companyId,
      name: input.name,
      createdAt: this.deps.clock.now(),
      membershipId: input.membershipId,
      runnerId: runner.id,
      path,
      restrictions: restrictionsOf(permissions),
    })
    await this.deps.audit.record({
      companyId,
      actorType: 'person',
      actorId: userId,
      action: 'project.opened',
      subjectType: 'Project',
      subjectId: project.id,
      outcome: 'success',
      metadata: { runnerId: runner.id, path },
    })
    try {
      const link = await sendRunnerRequest(this.deps, {
        runnerId: runner.id,
        userId,
        companyId,
        kind: 'link',
        payload: { projectId: project.id, companyId, path },
      })
      return { id: project.id, name: project.name, linkRequestId: link.id }
    } catch (error) {
      // o runner caiu entre a checagem e o envio: o projeto fica, mas "Sem computador"
      await this.deps.projectRunners.deleteByProject(project.id)
      throw error
    }
  }

  /** A pasta já é projeto da empresa neste runner → 409 com o projeto, sem duplicar. */
  private async assertNotOpened(runnerId: string, path: string): Promise<void> {
    const link = await this.deps.projectRunners.findByRunnerAndPath(
      runnerId,
      path,
    )
    if (!link) return
    const [existing] = await this.deps.projects.findManyByIds([link.projectId])
    throw new ConflictError(
      'project_exists',
      `${existing?.name ?? 'Este projeto'} já está aberto. Ir para o projeto?`,
      { projectId: link.projectId },
    )
  }
}
