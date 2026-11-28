import type { PersonAbility } from '@capricorn/authz'
import type { ProjectListRow, ProjectRepository } from '@capricorn/database'

import type { RunHub } from '../services/run-hub.js'

/** O que a barra lateral mostra de cada projeto, na ordem de prioridade. */
export type ProjectSituation =
  | { kind: 'your_turn'; count: number }
  | { kind: 'working'; count: number }
  | { kind: 'up_to_date' }
  | { kind: 'stopped'; since: string | null }
  | { kind: 'no_computer' }

export type ProjectItem = {
  id: string
  name: string
  path: string | null
  situation: ProjectSituation
}

export interface ListProjectsDeps {
  readonly projects: Pick<ProjectRepository, 'listForCompany'>
  readonly hub: Pick<RunHub, 'isOnline'>
}

/**
 * Pedido no Sua vez → agentes trabalhando → sem computador → runner ligado (em dia) → parado
 * desde a última vez que o runner apareceu.
 */
function situationOf(
  row: ProjectListRow,
  isOnline: (runnerId: string) => boolean,
): ProjectSituation {
  if (row.pendingApprovals > 0) {
    return { kind: 'your_turn', count: row.pendingApprovals }
  }
  if (row.runningRuns > 0) return { kind: 'working', count: row.runningRuns }
  if (row.runnerId === null) return { kind: 'no_computer' }
  if (isOnline(row.runnerId)) return { kind: 'up_to_date' }
  return {
    kind: 'stopped',
    since: row.runnerLastSeenAt?.toISOString() ?? null,
  }
}

/** Projetos da empresa com a situação de cada um. Dono e Admin veem todos; Membro, os dele. */
export class ListProjects {
  constructor(private readonly deps: ListProjectsDeps) {}

  async execute(input: {
    ability: PersonAbility
    companyId: string
    projectIds: readonly string[]
  }): Promise<ProjectItem[]> {
    // quem cria projetos (Dono e Admin) enxerga todos os da empresa
    const reach = input.ability.can('create', 'Project')
      ? 'all'
      : input.projectIds
    const rows = await this.deps.projects.listForCompany(input.companyId, reach)
    const isOnline = (runnerId: string) => this.deps.hub.isOnline(runnerId)
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      path: row.path,
      situation: situationOf(row, isOnline),
    }))
  }
}
