import { z } from 'zod'

import { AGENT_POST_KINDS } from './feed.ts'
import { agentBriefSchema } from './instructions.ts'
import {
  agentPermissionsSchema,
  permissionRequestSchema,
} from './permissions.ts'
import {
  MAX_SUBTASKS,
  PLAN_BRANCH_PREFIX,
  PLAN_SLUG_PATTERN,
  planProposalSchema,
  subtaskAssignmentSchema,
  TASK_RUN_ROLES,
  taskOutcomeSchema,
} from './plans.ts'

export type Envelope<T extends { type: string }> = {
  id: string
  type: T['type']
  payload: T
}

type Matching = { type: string; payload: { type: string } }

const envelope = <T extends z.ZodObject<{ type: z.ZodLiteral<string> }>>(
  payload: T,
) =>
  z
    .object({
      id: z.string().min(1),
      // sem o cast o TS usa o limite genérico (`string`) e os `Extract` por `type` viram `never`
      type: payload.shape.type as T['shape']['type'],
      payload,
    })
    .refine(
      (value) => (value as Matching).type === (value as Matching).payload.type,
      {
        message: 'type do envelope diferente do type do payload',
      },
    )

const seq = z.number().int().nonnegative()

const chatMessagePayload = z.object({
  type: z.literal('chat.message'),
  runId: z.string(),
  projectId: z.string(),
  agentId: z.string(),
  chatId: z.string(),
  text: z.string(),
  history: z.array(
    z.object({ role: z.enum(['person', 'agent']), text: z.string() }),
  ),
  /** Quem responde: o runner monta o agente por este resumo. */
  agent: agentBriefSchema,
  /** O nível de cada ação para este agente neste projeto, já resolvido pela nuvem. */
  permissions: agentPermissionsSchema,
})

/**
 * Um passo de plano (ou a resposta numa thread, `reply`) para o runner executar. O `prompt`
 * já vem montado (`buildTaskPrompt`); `workspace` é a worktree do plano (nula no `reply` fora
 * de plano); `resumeSessionId` retoma a sessão do Claude Code (`--resume`) depois de uma pausa.
 * `squadMembers`: quem pode receber subtarefa (o runner recusa outro id no `assign_subtasks`).
 */
const taskAssignPayload = z.object({
  type: z.literal('task.assign'),
  runId: z.string(),
  projectId: z.string(),
  agentId: z.string(),
  planId: z.string().nullable(),
  taskId: z.string().nullable(),
  threadId: z.string().nullable(),
  role: z.enum(TASK_RUN_ROLES),
  prompt: z.string(),
  agent: agentBriefSchema,
  permissions: agentPermissionsSchema,
  workspace: z
    .object({
      slug: z.string().max(60).regex(PLAN_SLUG_PATTERN),
      branch: z.string(),
      /** O commit que o runner faz na branch ao fim de uma execução concluída com mudanças. */
      commitMessage: z.string().min(1).max(500),
    })
    .refine(
      (workspace) => workspace.branch === PLAN_BRANCH_PREFIX + workspace.slug,
      {
        message: 'branch precisa ser capricorn/plan-<slug>',
        path: ['branch'],
      },
    )
    .nullable(),
  resumeSessionId: z.string().nullable(),
  squadMembers: z.array(z.object({ agentId: z.string(), name: z.string() })),
})

const runCancelPayload = z.object({
  type: z.literal('run.cancel'),
  runId: z.string(),
})

const runnerHelloPayload = z.object({
  type: z.literal('runner.hello'),
  runnerId: z.string(),
  projects: z.array(z.object({ projectId: z.string(), path: z.string() })),
  claudeLoggedIn: z.boolean(),
})

const runStartedPayload = z.object({
  type: z.literal('run.started'),
  runId: z.string(),
  seq,
})

const runDeltaPayload = z.object({
  type: z.literal('run.delta'),
  runId: z.string(),
  seq,
  text: z.string(),
})

const runToolPayload = z.object({
  type: z.literal('run.tool'),
  runId: z.string(),
  seq,
  name: z.string(),
  summary: z.string(),
})

const runFinishedPayload = z.object({
  type: z.literal('run.finished'),
  runId: z.string(),
  seq,
  status: z.enum(['completed', 'failed', 'cancelled']),
  text: z.string(),
  error: z.string().optional(),
  sessionId: z.string().optional(),
  costUsd: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
})

/**
 * O agente atualizou o perfil da memória com a tool `update_profile` (perfil inteiro). O
 * `profile` não é validado aqui: o runner valida com `memoryProfileSchema` antes de mandar e a
 * API valida de novo ao gravar. Assim um perfil inválido ainda passa pelo protocolo e a API
 * recusa e confirma (`ack`), em vez de descartar sem confirmar (o runner reenviaria para
 * sempre).
 */
const agentProfilePayload = z.object({
  type: z.literal('agent.profile'),
  runId: z.string(),
  agentId: z.string(),
  profile: z.unknown(),
})

/** O agente postou no feed (`feed_post`). `help_request` vai para o líder de outro squad. */
export const feedPostPayload = z
  .object({
    type: z.literal('feed.post'),
    runId: z.string(),
    agentId: z.string(),
    kind: z.enum(AGENT_POST_KINDS),
    text: z.string().max(4000),
    targetSquadId: z.string().nullable(),
  })
  .refine(
    (post) => post.kind !== 'help_request' || post.targetSquadId !== null,
    {
      message: 'help_request precisa de targetSquadId',
      path: ['targetSquadId'],
    },
  )

/** O líder distribuiu a tarefa (`assign_subtasks`). */
export const taskSubtasksPayload = z.object({
  type: z.literal('task.subtasks'),
  runId: z.string(),
  taskId: z.string(),
  subtasks: z.array(subtaskAssignmentSchema).min(1).max(MAX_SUBTASKS),
})

/** O revisor fechou a tarefa (`complete_task`). */
export const taskCompletePayload = z
  .object({
    type: z.literal('task.complete'),
    runId: z.string(),
    taskId: z.string(),
    outcome: taskOutcomeSchema,
    note: z.string().max(4000),
  })
  .refine(
    (complete) => complete.outcome === 'done' || complete.note.trim() !== '',
    {
      message: 'rework precisa dizer o que falta',
      path: ['note'],
    },
  )

/** A Capri propôs um plano (`propose_plan`): vira rascunho, ou substitui o do mesmo chat. */
export const planProposedPayload = z.object({
  type: z.literal('plan.proposed'),
  runId: z.string(),
  agentId: z.string(),
  plan: planProposalSchema,
})

/**
 * O agente pediu algo que precisa de aprovação. `hire`: o `request` não é validado aqui, como o
 * `profile` do `agent.profile` (a API valida com `hireProposalSchema` e confirma de qualquer
 * jeito, para o runner não reenviar um pedido inválido para sempre). `permission`: o pedido é
 * validado aqui.
 */
const approvalRequestedPayload = z.discriminatedUnion('kind', [
  z.object({
    type: z.literal('approval.requested'),
    runId: z.string(),
    agentId: z.string(),
    kind: z.literal('hire'),
    request: z.unknown(),
  }),
  z.object({
    type: z.literal('approval.requested'),
    runId: z.string(),
    agentId: z.string(),
    kind: z.literal('permission'),
    request: permissionRequestSchema,
  }),
])

// o payload é uma união por `kind`, que o `envelope` (feito para um objeto só) não aceita
const approvalRequestedEnvelope = z.object({
  id: z.string().min(1),
  type: z.literal('approval.requested'),
  payload: approvalRequestedPayload,
})

/**
 * A pessoa decidiu um pedido de permissão: a nuvem manda a resposta à tool que espera no runner.
 * `approvalId` nulo: a política de agora (exceção ou `—` do projeto) já decide e nenhum pedido
 * abriu — o runner perguntou com um nível velho.
 */
const approvalResolvedPayload = z.object({
  type: z.literal('approval.resolved'),
  approvalId: z.string().nullable(),
  runId: z.string(),
  requestKey: z.string().uuid(),
  decision: z.enum(['allow', 'deny']),
  message: z.string().nullable(),
})

/** Abre o seletor de pasta do sistema na máquina do runner. */
const folderPickPayload = z.object({
  type: z.literal('folder.pick'),
  requestId: z.string(),
})

const folderInspectPayload = z.object({
  type: z.literal('folder.inspect'),
  requestId: z.string(),
  path: z.string(),
})

const projectLinkPayload = z.object({
  type: z.literal('project.link'),
  requestId: z.string(),
  projectId: z.string(),
  companyId: z.string(),
  path: z.string(),
})

/**
 * Resposta do runner a um pedido (`folder.pick`, `folder.inspect`, `project.link`). O `data`
 * não é validado aqui: a API valida pelo `kind` do pedido.
 */
const runnerReplyPayload = z.discriminatedUnion('ok', [
  z.object({
    type: z.literal('runner.reply'),
    requestId: z.string(),
    ok: z.literal(true),
    data: z.unknown(),
  }),
  z.object({
    type: z.literal('runner.reply'),
    requestId: z.string(),
    ok: z.literal(false),
    code: z.string(),
    message: z.string(),
  }),
])

// o payload é uma união por `ok`, que o `envelope` (feito para um objeto só) não aceita
const runnerReplyEnvelope = z.object({
  id: z.string().min(1),
  type: z.literal('runner.reply'),
  payload: runnerReplyPayload,
})

const ackPayload = z.object({ type: z.literal('ack'), id: z.string() })

/** Comandos nuvem → runner. */
export const cloudCommandSchema = z.discriminatedUnion('type', [
  envelope(chatMessagePayload),
  envelope(taskAssignPayload),
  envelope(runCancelPayload),
  envelope(folderPickPayload),
  envelope(folderInspectPayload),
  envelope(projectLinkPayload),
  envelope(approvalResolvedPayload),
])

/**
 * Confirmação nuvem → runner de um evento recebido: `payload.id` é o `id` do envelope do
 * evento. O runner tira o evento do outbox (para de reenviar). Não é comando: não tem `ack`
 * de volta. É o mesmo formato do `ack` runner → nuvem.
 */
export const cloudAckSchema = envelope(ackPayload)

/** Eventos runner → nuvem. */
export const runnerEventSchema = z.discriminatedUnion('type', [
  envelope(runnerHelloPayload),
  envelope(runStartedPayload),
  envelope(runDeltaPayload),
  envelope(runToolPayload),
  envelope(runFinishedPayload),
  envelope(agentProfilePayload),
  envelope(feedPostPayload),
  envelope(taskSubtasksPayload),
  envelope(taskCompletePayload),
  envelope(planProposedPayload),
  approvalRequestedEnvelope,
  runnerReplyEnvelope,
  envelope(ackPayload),
])

export type CloudCommand = z.infer<typeof cloudCommandSchema>
export type ChatMessageCommand = Extract<CloudCommand, { type: 'chat.message' }>
export type TaskAssignCommand = Extract<CloudCommand, { type: 'task.assign' }>
export type ApprovalResolvedCommand = Extract<
  CloudCommand,
  { type: 'approval.resolved' }
>
export type RunCancelCommand = Extract<CloudCommand, { type: 'run.cancel' }>
export type CloudAck = z.infer<typeof cloudAckSchema>
export type RunnerEvent = z.infer<typeof runnerEventSchema>
export type RunEvent = Extract<
  RunnerEvent,
  { type: 'run.started' | 'run.delta' | 'run.tool' | 'run.finished' }
>
export type AgentProfileEvent = Extract<RunnerEvent, { type: 'agent.profile' }>
export type FeedPostEvent = Extract<RunnerEvent, { type: 'feed.post' }>
export type TaskSubtasksEvent = Extract<RunnerEvent, { type: 'task.subtasks' }>
export type TaskCompleteEvent = Extract<RunnerEvent, { type: 'task.complete' }>
export type PlanProposedEvent = Extract<RunnerEvent, { type: 'plan.proposed' }>
export type ApprovalRequestedEvent = Extract<
  RunnerEvent,
  { type: 'approval.requested' }
>
export type FolderPickCommand = Extract<CloudCommand, { type: 'folder.pick' }>
export type FolderInspectCommand = Extract<
  CloudCommand,
  { type: 'folder.inspect' }
>
export type ProjectLinkCommand = Extract<CloudCommand, { type: 'project.link' }>
export type RunnerReplyEvent = Extract<RunnerEvent, { type: 'runner.reply' }>
