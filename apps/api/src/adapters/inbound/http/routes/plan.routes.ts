import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { PLAN_STATUSES, TASK_KINDS, TASK_STATUSES } from '@capricorn/agents'
import { RANKS } from '@capricorn/authz'

import type { CancelPlan } from '../../../../application/use-cases/cancel-plan.use-case.js'
import type { ListPlans } from '../../../../application/use-cases/list-plans.use-case.js'
import type { ResumeTask } from '../../../../application/use-cases/resume-task.use-case.js'
import type { RetryTask } from '../../../../application/use-cases/retry-task.use-case.js'
import type { StartPlan } from '../../../../application/use-cases/start-plan.use-case.js'
import { bearerSecurity, idParam } from './schemas.js'

const tags = ['plans']

const agentMini = z.object({
  id: z.string(),
  name: z.string(),
  rank: z.enum(RANKS as [string, ...string[]]),
  iconFace: z.number().int(),
  iconScheme: z.enum(['a', 'b']),
})

const taskActivity = z
  .object({
    agentId: z.string(),
    agentName: z
      .string()
      .describe('O nome do agente; "Agente" se ele saiu da empresa.'),
    state: z
      .enum(['queued', 'working'])
      .describe(
        '`queued`: na fila (o agente está ocupado); `working`: rodando.',
      ),
    summary: z
      .string()
      .nullable()
      .describe(
        'Rodando: a última ferramenta (ex.: "Rodando npm run build", "Lendo app/page.tsx"); `null` na fila ou antes da primeira ferramenta.',
      ),
    at: z
      .string()
      .describe(
        'ISO: na fila, quando entrou; rodando, quando a última ferramenta começou (ou o início da execução).',
      ),
  })
  .nullable()
  .describe(
    'O que o agente da execução atual está fazendo agora; `null` sem execução na fila ou rodando.',
  )

const taskFields = {
  id: z.string(),
  n: z.number().int(),
  kind: z.enum(TASK_KINDS),
  title: z.string(),
  acceptance: z.string(),
  status: z.enum(TASK_STATUSES),
  squad: z.object({ id: z.string(), name: z.string() }).nullable(),
  dependsOn: z.array(z.number().int()),
  leader: agentMini.nullable(),
  assignee: agentMini.nullable(),
  verifier: agentMini.nullable(),
  attempts: z.number().int(),
  reworks: z.number().int(),
  failureReason: z.string().nullable(),
  queued: z
    .boolean()
    .describe(
      'A execução atual ainda não começou: o agente está ocupado ("Na fila").',
    ),
  activity: taskActivity,
  pausedApproval: z
    .object({ id: z.string(), summary: z.string(), expiredAt: z.string() })
    .nullable()
    .describe('O pedido de permissão que expirou e segura o passo.'),
  threadId: z
    .string()
    .nullable()
    .describe('A thread da tarefa (a subtarefa fala na da mãe).'),
}

const subtaskView = z.object({
  ...taskFields,
  subtasks: z
    .array(z.unknown())
    .describe('Sempre vazia: subtarefa não tem filhas.'),
})
const taskView = z.object({
  ...taskFields,
  subtasks: z
    .array(subtaskView)
    .describe(
      'As subtarefas da rodada atual (de rodadas reprovadas ficam de fora).',
    ),
})

const planView = z.object({
  id: z.string(),
  chatId: z.string(),
  proposedByRunId: z.string(),
  title: z.string(),
  summary: z.string(),
  slug: z.string(),
  branch: z.string(),
  worktreePath: z.string(),
  status: z.enum(PLAN_STATUSES),
  estimateUsd: z.number(),
  estimateMinutes: z.number().int(),
  costUsd: z.number().describe('Soma das execuções das tarefas do plano.'),
  working: z
    .number()
    .int()
    .describe(
      'Tarefas e subtarefas com o agente trabalhando agora (`activity.state` `working`).',
    ),
  queued: z
    .number()
    .int()
    .describe(
      'Tarefas e subtarefas com a execução na fila (`activity.state` `queued`).',
    ),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  fichaPath: z.string(),
  tasks: z.array(taskView),
})

const projectParams = z.object({ companyId: idParam, projectId: idParam })
const planParams = projectParams.extend({ planId: idParam })
const taskParams = planParams.extend({ taskId: idParam })

const ACCESS_ERRORS =
  '404 `not_found` (projeto fora do alcance, plano ou tarefa de outro projeto), 403 `forbidden` (quem não pode aprovar no projeto)'
const DISPATCH_ERRORS =
  '409 `project_without_runner`, 409 `agent_gone` (quem faria o passo saiu), 402 `spending_limit_reached`, 409 `plan_finished`'

export interface PlanRoutesOptions {
  readonly listPlans: Pick<ListPlans, 'execute'>
  readonly startPlan: Pick<StartPlan, 'execute'>
  readonly cancelPlan: Pick<CancelPlan, 'execute'>
  readonly resumeTask: Pick<ResumeTask, 'execute'>
  readonly retryTask: Pick<RetryTask, 'execute'>
}

/**
 * Os planos da Capri num projeto (painel "Plano"): ler é de quem lê o projeto; iniciar, cancelar,
 * retomar e tentar de novo são de quem pode aprovar nele (Dono, Admin e Membro do projeto).
 */
export const planRoutes: FastifyPluginAsyncZod<PlanRoutesOptions> = async (
  app,
  { listPlans, startPlan, cancelPlan, resumeTask, retryTask },
) => {
  const person = (request: {
    person: { userId: string }
    ability: Parameters<ListPlans['execute']>[0]['ability']
  }) => ({ ability: request.ability, userId: request.person.userId })

  app.get(
    '/companies/:companyId/projects/:projectId/plans',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Os planos do projeto, do mais novo para o mais antigo',
        description: 'Erros: 404 `not_found` (projeto fora do alcance).',
        params: projectParams,
        response: { 200: z.array(planView) },
      },
    },
    async (request) =>
      listPlans.execute({ ...person(request), ...request.params }),
  )

  app.post(
    '/companies/:companyId/projects/:projectId/plans/:planId/start',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Inicia o rascunho: uma thread por tarefa, o primeiro passo na hora',
        description: `Erros: ${ACCESS_ERRORS}, 409 \`plan_not_awaiting_start\` (já começou ou foi substituído), 409 \`project_without_runner\`.`,
        params: planParams,
        response: { 200: planView },
      },
    },
    async (request) =>
      startPlan.execute({ ...person(request), ...request.params }),
  )

  app.post(
    '/companies/:companyId/projects/:projectId/plans/:planId/cancel',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Cancela o plano: as tarefas abertas e as execuções em andamento param',
        description: `Erros: ${ACCESS_ERRORS}, 409 \`plan_finished\` (concluído, cancelado ou substituído).`,
        params: planParams,
        response: { 200: planView },
      },
    },
    async (request) =>
      cancelPlan.execute({ ...person(request), ...request.params }),
  )

  app.post(
    '/companies/:companyId/projects/:projectId/plans/:planId/tasks/:taskId/resume',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Retomar e pedir de novo: o passo pausado sem aprovação volta e o agente pede de novo',
        description: `Erros: ${ACCESS_ERRORS}, 409 \`task_not_paused\`, ${DISPATCH_ERRORS}.`,
        params: taskParams,
        response: { 200: planView },
      },
    },
    async (request) =>
      resumeTask.execute({ ...person(request), ...request.params }),
  )

  app.post(
    '/companies/:companyId/projects/:projectId/plans/:planId/tasks/:taskId/retry',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Tentar de novo: o passo que falhou recomeça',
        description: `Erros: ${ACCESS_ERRORS}, 409 \`task_not_failed\`, ${DISPATCH_ERRORS}.`,
        params: taskParams,
        response: { 200: planView },
      },
    },
    async (request) =>
      retryTask.execute({ ...person(request), ...request.params }),
  )
}
