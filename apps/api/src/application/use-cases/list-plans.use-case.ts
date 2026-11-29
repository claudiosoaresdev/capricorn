import {
  openProjectPlans,
  type PlansInput,
  type PlanView,
  type PlanViewDeps,
  presentPlans,
} from './plan-view.js'

export type ListPlansDeps = PlanViewDeps

/**
 * Os planos do projeto como o painel lê, do mais novo para o mais antigo: tarefas, subtarefas da
 * rodada, quem faz, "Na fila", o pedido que segura o passo e o custo. Quem lê o projeto lê os
 * planos; fora do alcance → 404.
 */
export class ListPlans {
  constructor(private readonly deps: ListPlansDeps) {}

  async execute(input: PlansInput): Promise<PlanView[]> {
    await openProjectPlans(this.deps, input)
    const plans = await this.deps.plans.listByProject(input.projectId)
    return presentPlans(this.deps, input.companyId, input.projectId, plans)
  }
}
