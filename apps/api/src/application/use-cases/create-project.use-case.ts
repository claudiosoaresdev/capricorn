import { AuthError } from '@capricorn/auth'
import type { PersonAbility } from '@capricorn/authz'
import type { ProjectRepository } from '@capricorn/database'

import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'

export interface CreateProjectDeps {
  readonly projects: Pick<ProjectRepository, 'create'>
  readonly clock: ClockPort
  readonly ids: IdGeneratorPort
}

/** Cria um projeto na empresa (Dono ou Admin). A pasta dele é ligada depois, pelo runner. */
export class CreateProject {
  constructor(private readonly deps: CreateProjectDeps) {}

  async execute(input: {
    ability: PersonAbility
    companyId: string
    name: string
  }): Promise<{ id: string; name: string }> {
    if (!input.ability.can('create', 'Project')) {
      throw new AuthError('forbidden', 'Só Dono ou Admin cria projetos.')
    }
    const project = await this.deps.projects.create({
      id: this.deps.ids.next(),
      companyId: input.companyId,
      name: input.name,
      createdAt: this.deps.clock.now(),
    })
    return { id: project.id, name: project.name }
  }
}
