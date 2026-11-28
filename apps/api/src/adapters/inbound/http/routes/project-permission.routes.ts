import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { AGENT_ACTIONS, RANKS } from '@capricorn/authz'

import type { GetProjectPermissions } from '../../../../application/use-cases/get-project-permissions.use-case.js'
import type { RevokePermissionException } from '../../../../application/use-cases/revoke-permission-exception.use-case.js'
import { bearerSecurity, idParam, noContent } from './schemas.js'

const tags = ['projects']

const upper = <T extends string>(values: readonly T[]) =>
  values.map((value) => value.toUpperCase()) as [
    Uppercase<T>,
    ...Uppercase<T>[],
  ]

/** Ranks e ações em maiúsculas (`OPERATOR`, `RUN_COMMAND`), como em todo o resto da API. */
const rankName = z.enum(upper(RANKS))
const actionName = z.enum(upper(AGENT_ACTIONS))

const decision = z.enum(['allow', 'ask', 'deny'])

const exceptionItem = z.object({
  id: z.string(),
  agentId: z.string(),
  agentName: z.string(),
  agentRank: rankName,
  action: actionName,
  grantedByName: z.string(),
  createdAt: z.string(),
  revokedAt: z.string().nullable(),
  reason: z.enum(['manual', 'rank_dropped']).nullable(),
})

const projectParams = z.object({ companyId: idParam, projectId: idParam })

export interface ProjectPermissionRoutesOptions {
  readonly getProjectPermissions: Pick<GetProjectPermissions, 'execute'>
  readonly revokePermissionException: Pick<RevokePermissionException, 'execute'>
}

/** Permissões do projeto: a matriz por rank, as exceções "Sempre para" e a revogação. */
export const projectPermissionRoutes: FastifyPluginAsyncZod<
  ProjectPermissionRoutesOptions
> = async (app, { getProjectPermissions, revokePermissionException }) => {
  app.get(
    '/companies/:companyId/projects/:projectId/permissions',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Matriz de permissões do projeto, exceções ativas e as que caíram',
        description:
          'A matriz aplica o padrão de cada rank e a política do projeto (sem exceções); chaves de rank e ação em MAIÚSCULAS. `exceptions`: as ativas. `fallen`: revogadas nos últimos 7 dias ou ativas concedidas num rank acima do de hoje do agente (`reason: rank_dropped`). Erros: 404 `not_found` (projeto fora do alcance).',
        params: projectParams,
        response: {
          200: z.object({
            matrix: z.record(rankName, z.record(actionName, decision)),
            exceptions: z.array(exceptionItem),
            fallen: z.array(exceptionItem),
          }),
        },
      },
    },
    async (request) =>
      getProjectPermissions.execute({
        person: request.person,
        companyId: request.params.companyId,
        projectId: request.params.projectId,
      }),
  )

  app.post(
    '/companies/:companyId/projects/:projectId/permissions/exceptions/:exceptionId/revoke',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Revoga uma exceção "Sempre para" (Dono/Admin)',
        description:
          'Erros: 403 `forbidden`, 404 `not_found` (projeto ou exceção inexistente), 409 `exception_already_revoked`.',
        params: projectParams.extend({ exceptionId: idParam }),
        response: { 204: noContent },
      },
    },
    async (request, reply) => {
      await revokePermissionException.execute({
        ability: request.ability,
        person: request.person,
        companyId: request.params.companyId,
        projectId: request.params.projectId,
        exceptionId: request.params.exceptionId,
      })
      return reply.code(204).send()
    },
  )
}
