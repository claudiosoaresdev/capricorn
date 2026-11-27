import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import {
  APPROVAL_STATUSES,
  APPROVAL_TYPES,
  personalitySchema,
  type Sector,
  SECTOR_LABELS,
} from '@capricorn/agents'
import { RANKS, ROLES } from '@capricorn/authz'

import type { ListApprovals } from '../../../../application/use-cases/list-approvals.use-case.js'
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
  createdAt: z.string(),
  expiresAt: z.string(),
  decidedBy: z.object({ userId: z.string(), name: z.string() }).optional(),
  decidedAt: z.string().optional(),
  undoUntil: z.string().optional(),
  rejectReason: z.string().optional(),
  failureReason: z.string().optional(),
  approvers: z.array(
    z.object({
      userId: z.string(),
      name: z.string(),
      role: z.enum(ROLES as [string, ...string[]]),
    }),
  ),
})

export interface ApprovalRoutesOptions {
  readonly listApprovals: Pick<ListApprovals, 'execute'>
}

/**
 * Sua vez (spec 14.1): pedidos dos agentes que esperam uma pessoa. Dono e Admin veem os de
 * todos os projetos; Membro, só os dos projetos dele.
 */
export const approvalRoutes: FastifyPluginAsyncZod<
  ApprovalRoutesOptions
> = async (app, { listApprovals }) => {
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
}
