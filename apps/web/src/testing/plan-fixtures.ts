import type { PlanAgent, PlanTask, PlanView } from '@/lib/api/types'

/** ISO da hora local de 29/11/2026 (as telas mostram a hora local). */
export const at = (hour: number, minute: number, second = 0) =>
  new Date(2026, 10, 29, hour, minute, second).toISOString()

/** Agentes do plano "Central de ajuda" do Paper. */
export const planAgent = (over: Partial<PlanAgent> = {}): PlanAgent => ({
  id: 'nyx',
  name: 'Nyx',
  rank: 'elite',
  iconFace: 1,
  iconScheme: 'a',
  ...over,
})
export const nyx = planAgent()
export const vex = planAgent({ id: 'vex', name: 'Vex', rank: 'specialist' })
export const mika = planAgent({ id: 'mika', name: 'Mika' })
export const rook = planAgent({ id: 'rook', name: 'Rook', rank: 'specialist' })
export const juno = planAgent({ id: 'juno', name: 'Juno', rank: 'operator' })
export const pip = planAgent({ id: 'pip', name: 'Pip', rank: 'recruit' })
export const capriAgent = planAgent({
  id: 'capri',
  name: 'Capri',
  rank: 'legend',
})

export const planTask = (over: Partial<PlanTask> = {}): PlanTask => ({
  id: 't1',
  n: 1,
  kind: 'work',
  title: 'Guias de primeiros passos',
  acceptance: '4 guias, cada um com um passo testado do começo ao fim',
  status: 'pending',
  squad: { id: 's-docs', name: 'Squad Docs' },
  dependsOn: [],
  leader: nyx,
  assignee: null,
  verifier: null,
  attempts: 0,
  reworks: 0,
  failureReason: null,
  queued: false,
  activity: null,
  pausedApproval: null,
  threadId: null,
  subtasks: [],
  ...over,
})

/** Subtarefa (padrão: Juno, "Guia de instalação", concluída). */
export const subtask = (over: Partial<PlanTask> = {}): PlanTask =>
  planTask({
    id: 'st1',
    n: 1,
    kind: 'subtask',
    title: 'Guia de instalação',
    acceptance: '',
    leader: null,
    assignee: juno,
    status: 'done',
    ...over,
  })

/** As 5 tarefas do Paper ("Montado · Aguardando início"). */
export const helpCenterTasks = (): PlanTask[] => [
  planTask(),
  planTask({
    id: 't2',
    n: 2,
    title: 'Busca em português',
    acceptance: '"instalar" acha "instalação"; testes da busca verdes',
    squad: { id: 's-busca', name: 'Squad Busca' },
    leader: vex,
  }),
  planTask({
    id: 't3',
    n: 3,
    title: 'Visual das páginas',
    acceptance: 'segue o design system; contraste AA nos dois temas',
    squad: { id: 's-ui', name: 'Squad Interface' },
    leader: mika,
    dependsOn: [1, 2],
  }),
  planTask({
    id: 't4',
    n: 4,
    kind: 'verify',
    title: 'Verificar os critérios',
    acceptance: 'Os critérios de aceite das tarefas',
    squad: null,
    leader: null,
    verifier: rook,
    dependsOn: [3],
  }),
  planTask({
    id: 't5',
    n: 5,
    kind: 'document',
    title: 'Documentar',
    acceptance: 'A ficha escrita',
    squad: null,
    leader: null,
    assignee: capriAgent,
    dependsOn: [4],
  }),
]

/** Plano "Central de ajuda" aguardando início (o rascunho do Paper). */
export const planView = (over: Partial<PlanView> = {}): PlanView => ({
  id: 'pl1',
  chatId: 'chat1',
  proposedByRunId: 'r1',
  title: 'Central de ajuda',
  summary: 'Guias de primeiros passos, busca em português e o visual do site.',
  slug: 'central-de-ajuda',
  branch: 'capricorn/plan-central-de-ajuda',
  worktreePath: '~/.capricorn/worktrees/p1/central-de-ajuda',
  status: 'awaiting_start',
  estimateUsd: 3.8,
  estimateMinutes: 40,
  costUsd: 0,
  createdAt: at(18, 20),
  startedAt: null,
  finishedAt: null,
  fichaPath: 'docs/funcionalidades/central-de-ajuda.md',
  tasks: helpCenterTasks(),
  working: 0,
  queued: 0,
  ...over,
})

/** Troca as tarefas pelo número (`n`) com o que muda em cada uma. */
export function withTasks(
  plan: PlanView,
  changes: Record<number, Partial<PlanTask>>,
): PlanView {
  return {
    ...plan,
    tasks: plan.tasks.map((task) => ({ ...task, ...changes[task.n] })),
  }
}
