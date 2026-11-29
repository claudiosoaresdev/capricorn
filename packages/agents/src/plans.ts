import { z } from 'zod'

import { type Rank, RANK_ORDER } from '@capricorn/authz'
import { ranks } from '@capricorn/design-tokens'

export const PLAN_STATUSES = [
  'awaiting_start',
  'running',
  'paused',
  'no_credit',
  'failed',
  'completed',
  'cancelled',
  'replaced',
] as const
export type PlanStatus = (typeof PLAN_STATUSES)[number]

export const TASK_KINDS = ['work', 'verify', 'document', 'subtask'] as const
export type TaskKind = (typeof TASK_KINDS)[number]

export const TASK_STATUSES = [
  'pending',
  'waiting_leader',
  'waiting_reviewer',
  'distributing',
  'working',
  'reviewing',
  'paused_no_approval',
  'paused_no_credit',
  'failed',
  'done',
  'cancelled',
] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

/** Papel de uma execução num plano (ou na thread, `reply`). */
export const TASK_RUN_ROLES = [
  'distribute',
  'work',
  'review',
  'verify',
  'document',
  'reply',
] as const
export type TaskRunRole = (typeof TASK_RUN_ROLES)[number]

/** Tools do Capricorn que o runner dá ao agente conforme o papel da execução. */
export const AGENT_TOOLS = [
  'feed_post',
  'assign_subtasks',
  'complete_task',
  'propose_plan',
] as const
export type AgentTool = (typeof AGENT_TOOLS)[number]

export const TASK_ROLE_TOOLS: Record<TaskRunRole, readonly AgentTool[]> = {
  distribute: ['assign_subtasks', 'feed_post'],
  work: ['feed_post'],
  review: ['complete_task', 'feed_post'],
  verify: ['complete_task', 'feed_post'],
  document: ['complete_task'],
  // a resposta é o texto final da execução (`resultText`): nenhuma tool de feed
  reply: [],
}

/** 1 nova tentativa automática antes de Falhou. */
export const MAX_TASK_ATTEMPTS = 2
/** Reprovas (`rework`) por tarefa, contando a do Verificar; depois, Falhou. */
export const MAX_REWORKS = 2
export const MAX_SUBTASKS = 8
/** Tarefas de trabalho, antes de Verificar e Documentar. */
export const MAX_PLAN_TASKS = 12
export const VERIFY_TASK_TITLE = 'Verificar os critérios'
export const DOCUMENT_TASK_TITLE = 'Documentar'
export const PLAN_BRANCH_PREFIX = 'capricorn/plan-'
/** Onde ficam as worktrees dos planos no computador do runner (`<dir>/<projectId>/<slug>`). */
export const PLAN_WORKTREES_DIR = '~/.capricorn/worktrees'

/** A worktree de um plano, como a tela mostra (o caminho é determinístico). */
export const planWorktreePath = (projectId: string, slug: string) =>
  `${PLAN_WORKTREES_DIR}/${projectId}/${slug}`

/** Mensagem do commit que o runner faz na branch do plano ao fim de uma execução concluída. */
export const planCommitMessage = (
  planTitle: string,
  n: number,
  title: string,
) => `${planTitle}: tarefa ${n} · ${title}`
export const FICHA_DIR = 'docs/funcionalidades'
export const NO_GIT_MESSAGE = 'O projeto não usa git: planos precisam de git.'

/**
 * O plano que a Capri propõe com `propose_plan`. As tarefas vêm numeradas 1..k na ordem e
 * só dependem de tarefas anteriores (sem ciclo por construção), sem repetir dependência.
 */
export const planProposalSchema = z
  .object({
    title: z.string().min(1).max(120),
    summary: z.string().max(2000),
    estimateUsd: z.number().nonnegative(),
    estimateMinutes: z.number().int().positive(),
    tasks: z
      .array(
        z.object({
          n: z.number().int().positive(),
          title: z.string().min(1).max(200),
          acceptance: z.string().min(1).max(1000),
          squadId: z.string().min(1),
          dependsOn: z.array(z.number().int().positive()),
        }),
      )
      .min(1)
      .max(MAX_PLAN_TASKS),
  })
  .superRefine((plan, ctx) => {
    plan.tasks.forEach((task, index) => {
      if (task.n !== index + 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['tasks', index, 'n'],
          message: `A tarefa ${index + 1} precisa ter n = ${index + 1}.`,
        })
      }
      if (task.dependsOn.some((dependency) => dependency >= task.n)) {
        ctx.addIssue({
          code: 'custom',
          path: ['tasks', index, 'dependsOn'],
          message: `A tarefa ${task.n} só pode depender de tarefas anteriores.`,
        })
      }
      if (new Set(task.dependsOn).size !== task.dependsOn.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['tasks', index, 'dependsOn'],
          message: `A tarefa ${task.n} repete uma dependência.`,
        })
      }
    })
  })
export type PlanProposal = z.infer<typeof planProposalSchema>

export const subtaskAssignmentSchema = z.object({
  title: z.string().min(1).max(200),
  detail: z.string().max(4000),
  assigneeId: z.string().min(1),
})
export type SubtaskAssignment = z.infer<typeof subtaskAssignmentSchema>

export const taskOutcomeSchema = z.enum(['done', 'rework'])
export type TaskOutcome = z.infer<typeof taskOutcomeSchema>

const SLUG_MAX = 60

/** Formato do slug do plano (worktree, branch e ficha): `[a-z0-9]` em grupos separados por `-`. */
export const PLAN_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

const slugBase = (title: string) =>
  title
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

const fit = (base: string, suffix: string) =>
  base.slice(0, SLUG_MAX - suffix.length).replace(/-+$/, '') + suffix

/**
 * Slug do plano (worktree, branch e ficha): minúsculas, sem acento, `[a-z0-9-]`, até 60;
 * já usado → `-2`, `-3`…; nada sobra do título → `plano`.
 */
export function slugForPlan(title: string, taken: readonly string[]): string {
  const base = slugBase(title) || 'plano'
  const used = new Set(taken)
  let slug = fit(base, '')
  for (let n = 2; used.has(slug); n++) slug = fit(base, `-${n}`)
  return slug
}

export interface TaskPromptInput {
  role: TaskRunRole
  plan: { title: string; summary: string }
  task: { n: number; title: string; acceptance: string }
  subtask: { title: string; detail: string } | null
  squad: {
    name: string
    members: { agentId: string; name: string; roleTitle: string; rank: Rank }[]
  } | null
  reports: { by: string; title: string; text: string }[]
  note: string | null
  thread: { by: string; text: string }[]
  fichaPath: string | null
  resumed: boolean
}

function roleParagraph(input: TaskPromptInput): string {
  switch (input.role) {
    case 'distribute':
      return `Você é o líder do squad nesta tarefa: não faça o trabalho agora. Leia a tarefa e o aceite, divida em até ${MAX_SUBTASKS} subtarefas e chame assign_subtasks uma vez, com quem faz cada uma (o id do agente do squad). Squad com só você: atribua tudo a você.`
    case 'work':
      return 'Faça a subtarefa na pasta atual (a worktree do plano). Termine com um relato curto ao líder: o que fez, arquivos e testes.'
    case 'review':
      return 'Leia os relatos e confira o aceite. Chame complete_task com done, ou rework com o que falta.'
    case 'verify':
      return 'Você não fez nenhuma parte deste plano. Confira cada critério de aceite. Se o critério for um teste automatizado, rode o teste: verde basta como evidência. Chame complete_task.'
    case 'document':
      return `Escreva ou atualize ${input.fichaPath ?? FICHA_DIR} com: título, o que faz, como usar, critérios de aceite e onde está no código. Depois chame complete_task(done). Sua resposta final é o resumo do plano em até 3 linhas, citando a ficha.`
    case 'reply':
      return 'Responda na thread em até 5 linhas.'
  }
}

const rankLabel = (rank: Rank) => ranks[RANK_ORDER[rank]]!.label

/** O pedido de uma execução de plano (o `prompt` do `task.assign`). */
export function buildTaskPrompt(input: TaskPromptInput): string {
  const sections: string[][] = [
    [roleParagraph(input)],
    [`Plano: ${input.plan.title}`, input.plan.summary],
    [
      `Tarefa ${input.task.n}: ${input.task.title}`,
      `Aceite: ${input.task.acceptance}`,
    ],
  ]
  if (input.subtask !== null) {
    sections.push([`Subtarefa: ${input.subtask.title}`, input.subtask.detail])
  }
  if (input.squad !== null) {
    sections.push([
      `Squad ${input.squad.name}:`,
      ...input.squad.members.map(
        (member) =>
          `- ${member.agentId}: ${member.name}, ${member.roleTitle} (${rankLabel(member.rank)})`,
      ),
    ])
  }
  if (input.reports.length > 0) {
    sections.push([
      'Relatos:',
      ...input.reports.map(
        (report) => `${report.by} · ${report.title}:\n${report.text}`,
      ),
    ])
  }
  if (input.thread.length > 0) {
    sections.push([
      'Thread:',
      ...input.thread.map((post) => `${post.by}: ${post.text}`),
    ])
  }
  if (input.note !== null) sections.push([`Orientação: ${input.note}`])
  if (input.resumed) {
    sections.push([
      'O pedido anterior expirou sem decisão. Peça de novo o que precisar.',
    ])
  }
  return sections.map((lines) => lines.join('\n')).join('\n\n')
}
