import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { PERMISSION_ACTIONS, PERMISSION_LEVELS } from '@capricorn/agents'
import { AGENT_ACTIONS, RANKS } from '@capricorn/authz'

import type { GetProjectPermissions } from '../../../../application/use-cases/get-project-permissions.use-case.js'
import type { GrantPermissionException } from '../../../../application/use-cases/grant-permission-exception.use-case.js'
import type { RevokePermissionException } from '../../../../application/use-cases/revoke-permission-exception.use-case.js'
import type { SetPermissionCell } from '../../../../application/use-cases/set-permission-cell.use-case.js'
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

/** As ações que a tela edita; `MERGE`, `PLAN` e `HIRE` ficam no padrão do rank. */
const editableAction = z
  .enum(PERMISSION_ACTIONS)
  .describe('Só `READ`, `EDIT`, `RUN_COMMAND` ou `PUSH`.')

const exceptionItem = z.object({
  id: z.string(),
  agentId: z.string(),
  agentName: z.string(),
  agentRank: rankName.describe('O rank de hoje do agente.'),
  grantedAtRank: rankName.describe(
    'O rank quando a exceção foi dada: vale enquanto o agente for esse ou mais.',
  ),
  action: actionName,
  grantedByName: z.string(),
  createdAt: z.string(),
  revokedAt: z.string().nullable(),
  reason: z.enum(['manual', 'rank_dropped']).nullable(),
})

const projectParams = z.object({ companyId: idParam, projectId: idParam })

const permissionsView = z.object({
  matrix: z.record(rankName, z.record(actionName, decision)),
  exceptions: z.array(exceptionItem),
  fallen: z.array(exceptionItem),
})

export interface ProjectPermissionRoutesOptions {
  readonly getProjectPermissions: Pick<GetProjectPermissions, 'execute'>
  readonly revokePermissionException: Pick<RevokePermissionException, 'execute'>
  readonly setPermissionCell: Pick<SetPermissionCell, 'execute'>
  readonly grantPermissionException: Pick<GrantPermissionException, 'execute'>
}

/**
 * Permissões do projeto: a matriz por rank (e a edição de uma célula), as exceções "Sempre
 * para", dar e revogar exceção.
 */
export const projectPermissionRoutes: FastifyPluginAsyncZod<
  ProjectPermissionRoutesOptions
> = async (
  app,
  {
    getProjectPermissions,
    revokePermissionException,
    setPermissionCell,
    grantPermissionException,
  },
) => {
  app.get(
    '/companies/:companyId/projects/:projectId/permissions',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Matriz de permissões do projeto, exceções ativas e as que caíram',
        description:
          'A matriz aplica o padrão de cada rank e a política do projeto (sem exceções): o ✓ do projeto vale `allow` mesmo acima do rank, o — vale `deny` e o ! vale `ask`; chaves de rank e ação em MAIÚSCULAS. Uma exceção ativa do agente ganha do — (não aparece na matriz). `exceptions`: as ativas. `fallen`: revogadas nos últimos 7 dias ou ativas concedidas num rank acima do de hoje do agente (`reason: rank_dropped`). Erros: 404 `not_found` (projeto fora do alcance).',
        params: projectParams,
        response: { 200: permissionsView },
      },
    },
    async (request) =>
      getProjectPermissions.execute({
        person: request.person,
        companyId: request.params.companyId,
        projectId: request.params.projectId,
      }),
  )

  app.put(
    '/companies/:companyId/projects/:projectId/permissions/matrix',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Muda uma célula da matriz (rank × ação) do projeto (Dono/Admin)',
        description:
          'Grava o nível (`allow` = ✓, `ask` = !, `deny` = —) de uma ação editável para o rank no projeto e devolve o mesmo corpo do `GET …/permissions`, já recalculado. Audita `permission.matrix_changed` quando o nível muda. Erros: 422 `invalid_request` (ação fora das 4 editáveis), 403 `forbidden`, 404 `not_found` (projeto fora do alcance).',
        params: projectParams,
        body: z.object({
          rank: rankName.describe(
            'O rank em MAIÚSCULAS (`RECRUIT` … `LEGEND`).',
          ),
          action: editableAction,
          level: z
            .enum(PERMISSION_LEVELS)
            .describe('`allow` (✓), `ask` (!) ou `deny` (—).'),
        }),
        response: { 200: permissionsView },
      },
    },
    async (request) =>
      setPermissionCell.execute({
        ability: request.ability,
        person: request.person,
        companyId: request.params.companyId,
        projectId: request.params.projectId,
        ...request.body,
      }),
  )

  app.post(
    '/companies/:companyId/projects/:projectId/permissions/exceptions',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Dá uma exceção "Sempre para" a um agente no projeto (Dono/Admin)',
        description:
          'A exceção vale no rank de hoje do agente e ganha do — do projeto. Audita `permission.exception_granted`. Erros: 422 `invalid_request` (ação fora das 4 editáveis ou `agentId` que não é UUID), 403 `forbidden`, 404 `not_found` (projeto fora do alcance; agente inexistente ou de outra empresa), 409 `exception_exists` (já há uma ativa igual).',
        params: projectParams,
        body: z.object({
          agentId: z.uuid().describe('O agente que ganha a exceção.'),
          action: editableAction,
        }),
        response: { 201: z.object({ id: z.string() }) },
      },
    },
    async (request, reply) => {
      const created = await grantPermissionException.execute({
        ability: request.ability,
        person: request.person,
        companyId: request.params.companyId,
        projectId: request.params.projectId,
        ...request.body,
      })
      return reply.code(201).send(created)
    },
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
