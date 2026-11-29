import type { TaskStatus } from '@capricorn/agents'
import type {
  PlanRepository,
  ProjectRepository,
  TeamRepository,
  TeamTreeAgent,
} from '@capricorn/database'

import {
  FINISHED_PLAN_STATUSES,
  openProjectPlans,
  type PlansInput,
} from './plan-view.js'

/** Um agente na lista do @ ("AGENTES DESTE PROJETO"). */
export interface Mentionable {
  agentId: string
  name: string
  /** O squad de agora; `null` para a Capri. */
  squadName: string | null
  /**
   * `working`: tem execução na fila ou rodando; `waiting`: tem tarefa aberta num plano em
   * andamento do projeto, mas nada rodando; `idle`: nada a fazer agora.
   */
  status: 'working' | 'waiting' | 'idle'
}

export interface MentionablesDeps {
  readonly teams: Pick<TeamRepository, 'listTree' | 'findCapri'>
  readonly plans: Pick<PlanRepository, 'listByProject'>
}

/** Tarefa que não anda mais: quem está nela não espera nada. */
const CLOSED_TASK_STATUSES: readonly TaskStatus[] = [
  'done',
  'failed',
  'cancelled',
]

/**
 * Quem a pessoa pode mencionar no feed do projeto: a Capri (sempre, primeiro) e os agentes com
 * alguma tarefa (líder, responsável ou revisor) nos planos do projeto, por nome. Quem saiu da
 * empresa fica de fora.
 */
export async function mentionablesOf(
  deps: MentionablesDeps,
  companyId: string,
  projectId: string,
): Promise<Mentionable[]> {
  const [tree, capri, plans] = await Promise.all([
    deps.teams.listTree(companyId),
    deps.teams.findCapri(companyId),
    deps.plans.listByProject(projectId),
  ])
  const inSquads = new Map<string, { agent: TeamTreeAgent; squad: string }>(
    tree.flatMap((team) =>
      team.squads.flatMap((squad) =>
        squad.agents.map((agent) => [agent.id, { agent, squad: squad.name }]),
      ),
    ),
  )
  const withTask = new Set<string>()
  const waiting = new Set<string>()
  for (const plan of plans) {
    const active = !FINISHED_PLAN_STATUSES.includes(plan.status)
    for (const task of plan.tasks) {
      const open = active && !CLOSED_TASK_STATUSES.includes(task.status)
      for (const id of [task.leaderId, task.assigneeId, task.verifierId]) {
        if (id === null) continue
        withTask.add(id)
        if (open) waiting.add(id)
      }
    }
  }
  const statusOf = (agent: TeamTreeAgent): Mentionable['status'] => {
    if (agent.activeRuns > 0) return 'working'
    return waiting.has(agent.id) ? 'waiting' : 'idle'
  }
  const agents = [...withTask]
    .flatMap((id) => {
      const found = inSquads.get(id)
      return found ? [found] : []
    })
    .map(({ agent, squad }) => ({
      agentId: agent.id,
      name: agent.name,
      squadName: squad,
      status: statusOf(agent),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  if (!capri) return agents
  return [
    {
      agentId: capri.id,
      name: capri.name,
      squadName: null,
      status: statusOf(capri),
    },
    // a Capri não tem squad: nunca está na lista de cima
    ...agents,
  ]
}

export interface ListMentionablesDeps extends MentionablesDeps {
  readonly projects: Pick<ProjectRepository, 'findManyByIds'>
}

/** A lista do @ do feed do projeto. Quem lê o projeto lê a lista; fora do alcance → 404. */
export class ListMentionables {
  constructor(private readonly deps: ListMentionablesDeps) {}

  async execute(input: PlansInput): Promise<{ agents: Mentionable[] }> {
    await openProjectPlans(this.deps, input)
    return {
      agents: await mentionablesOf(this.deps, input.companyId, input.projectId),
    }
  }
}
