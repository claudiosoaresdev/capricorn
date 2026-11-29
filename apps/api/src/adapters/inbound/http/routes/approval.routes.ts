import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import {
  APPROVAL_STATUSES,
  APPROVAL_TYPES,
  FLOW_ACTIONS,
  personalitySchema,
  type Sector,
  SECTOR_LABELS,
} from '@capricorn/agents'
import { RANKS, ROLES } from '@capricorn/authz'

import type { DecideApproval } from '../../../../application/use-cases/decide-approval.use-case.js'
import type { ListApprovals } from '../../../../application/use-cases/list-approvals.use-case.js'
import type { UndoApproval } from '../../../../application/use-cases/undo-approval.use-case.js'
import { bearerSecurity, idParam } from './schemas.js'

const tags = ['approvals']

const SECTORS = Object.keys(SECTOR_LABELS) as [Sector, ...Sector[]]
const iconScheme = z.enum(['a', 'b'])

const approvalItem = z.object({
  id: z.string(),
  type: z.enum(APPROVAL_TYPES),
  status: z.enum(APPROVAL_STATUSES),
  optional: z.boolean(),
  project: z.object({ id: z.string(), name: z.string() }),
  requestedBy: z.object({
    agentId: z.string(),
    name: z.string(),
    iconFace: z.number().int(),
    iconScheme,
    rank: z.enum(RANKS as [string, ...string[]]),
    roleTitle: z.string(),
  }),
  hire: z
    .object({
      name: z.string(),
      iconFace: z.number().int(),
      iconScheme,
      roleTitle: z.string(),
      sector: z.enum(SECTORS),
      squadName: z.string(),
      personality: personalitySchema,
      reportSample: z.string(),
      reason: z.string(),
      modelId: z.string(),
    })
    .optional(),
  permission: z
    .object({
      action: z.enum(FLOW_ACTIONS),
      toolName: z.string(),
      command: z.string().nullable(),
      path: z.string().nullable(),
      always: z.boolean(),
    })
    .optional(),
  canAlways: z.boolean(),
  createdAt: z.string(),
  expiresAt: z.string(),
  decidedBy: z.object({ userId: z.string(), name: z.string() }).optional(),
  decidedAt: z.string().optional(),
  undoUntil: z.string().optional(),
  rejectReason: z.string().optional(),
  failureReason: z.string().optional(),
  hiredAgentId: z.string().optional(),
  state: z
    .literal('expired_blocking')
    .optional()
    .describe(
      'A permissão expirou e segura um passo de plano (Pausado · Sem aprovação) até alguém retomar.',
    ),
  task: z
    .object({
      planId: z.string(),
      taskId: z.string(),
      n: z.number().int(),
      title: z.string(),
    })
    .optional()
    .describe('Só no `expired_blocking`: a tarefa de cima do passo pausado.'),
  approvers: z.array(
    z.object({
      userId: z.string(),
      name: z.string(),
      role: z.enum(ROLES as [string, ...string[]]),
    }),
  ),
})

/** Limite do motivo da recusa (spec 14.1). */
const REJECT_REASON_MAX_CHARS = 500

const approvalParams = z.object({ companyId: idParam, approvalId: idParam })
const approvalResponse = z.object({ approval: approvalItem })

const rejectBody = z
  .object({
    reason: z
      .string()
      .trim()
      .max(REJECT_REASON_MAX_CHARS)
      .optional()
      .transform((reason) => (reason === '' ? undefined : reason)),
  })
  // sem corpo nenhum (o fetch sem body chega como `null`)
  .nullish()

const approveBody = z
  .object({ always: z.boolean().optional() })
  // sem corpo nenhum (o fetch sem body chega como `null`)
  .nullish()

const DECIDE_ERRORS =
  'Erros: 404 `not_found` (pedido inexistente, de outra empresa ou de projeto fora do alcance), 409 `approval_already_decided` (outra pessoa decidiu antes), 410 `approval_expired` (passou de 24 h; o pedido vira expirado).'

export interface ApprovalRoutesOptions {
  readonly listApprovals: Pick<ListApprovals, 'execute'>
  readonly decideApproval: Pick<DecideApproval, 'execute'>
  readonly undoApproval: Pick<UndoApproval, 'execute'>
}

/**
 * Sua vez (spec 14.1): pedidos dos agentes que esperam uma pessoa. Dono e Admin veem os de
 * todos os projetos; Membro, só os dos projetos dele.
 */
export const approvalRoutes: FastifyPluginAsyncZod<
  ApprovalRoutesOptions
> = async (app, { listApprovals, decideApproval, undoApproval }) => {
  app.get(
    '/companies/:companyId/approvals',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Pedidos pendentes e os decididos nas últimas 24 h (membro: só dos projetos dele)',
        description:
          'Erros: 404 `not_found` (projeto de `projectId` fora do alcance da pessoa).',
        params: z.object({ companyId: idParam }),
        querystring: z.object({ projectId: idParam.optional() }),
        response: {
          200: z.object({
            items: z.array(approvalItem),
            pendingCount: z.number().int(),
          }),
        },
      },
    },
    async (request) =>
      listApprovals.execute({
        person: request.person,
        ability: request.ability,
        companyId: request.params.companyId,
        projectId: request.query.projectId,
      }),
  )

  app.post(
    '/companies/:companyId/approvals/:approvalId/approve',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Aprova o pedido; executa quando a janela de desfazer (30 s) acaba',
        description: `${DECIDE_ERRORS} Com \`always\` (Sempre para {agente} neste projeto): 422 \`always_not_allowed\` (pedido que não é de permissão), 403 \`forbidden\` (só Dono ou Admin).`,
        params: approvalParams,
        body: approveBody,
        response: { 200: approvalResponse },
      },
    },
    async (request) => ({
      approval: await decideApproval.execute({
        ability: request.ability,
        userId: request.person.userId,
        companyId: request.params.companyId,
        approvalId: request.params.approvalId,
        decision: 'approve',
        always: request.body?.always,
      }),
    }),
  )

  app.post(
    '/companies/:companyId/approvals/:approvalId/reject',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Recusa o pedido, com um motivo opcional (até 500 caracteres)',
        description: DECIDE_ERRORS,
        params: approvalParams,
        body: rejectBody,
        response: { 200: approvalResponse },
      },
    },
    async (request) => ({
      approval: await decideApproval.execute({
        ability: request.ability,
        userId: request.person.userId,
        companyId: request.params.companyId,
        approvalId: request.params.approvalId,
        decision: 'reject',
        reason: request.body?.reason,
      }),
    }),
  )

  app.post(
    '/companies/:companyId/approvals/:approvalId/undo',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Desfaz a própria decisão dentro da janela; o pedido volta a pendente',
        description:
          'Erros: 404 `not_found` (pedido inexistente ou de outra empresa), 409 `approval_undo_closed` (janela encerrada, outra pessoa decidiu ou já executado).',
        params: approvalParams,
        response: { 200: approvalResponse },
      },
    },
    async (request) => ({
      approval: await undoApproval.execute({
        ability: request.ability,
        userId: request.person.userId,
        companyId: request.params.companyId,
        approvalId: request.params.approvalId,
      }),
    }),
  )
}
