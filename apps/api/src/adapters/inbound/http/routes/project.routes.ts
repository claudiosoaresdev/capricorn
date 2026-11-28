import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import {
  DEFAULT_PROJECT_PERMISSIONS,
  projectPermissionsSchema,
} from '@capricorn/agents'

import type { CreateProject } from '../../../../application/use-cases/create-project.use-case.js'
import type { ListProjects } from '../../../../application/use-cases/list-projects.use-case.js'
import { bearerSecurity, idParam, nameField, pathField } from './schemas.js'

const tags = ['projects']

const companyParams = z.object({ companyId: idParam })

// `permissions` só vale com `path`; `path` sozinho usa as permissões padrão
const createBody = z
  .object({
    name: nameField,
    path: pathField.optional(),
    permissions: projectPermissionsSchema.optional(),
  })
  .refine((body) => body.permissions === undefined || body.path !== undefined, {
    path: ['path'],
    error: 'Informe o caminho da pasta.',
  })

const situation = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('your_turn'), count: z.number().int() }),
  z.object({ kind: z.literal('working'), count: z.number().int() }),
  z.object({ kind: z.literal('up_to_date') }),
  z.object({ kind: z.literal('stopped'), since: z.string().nullable() }),
  z.object({ kind: z.literal('no_computer') }),
])

export interface ProjectRoutesOptions {
  readonly createProject: Pick<CreateProject, 'execute'>
  readonly listProjects: Pick<ListProjects, 'execute'>
}

/**
 * Projetos da empresa. Pela interface, a pasta vem junto e o runner ligado da pessoa liga
 * projeto → pasta (`project.link`); pelo CLI, a pasta é ligada depois, no `runner.hello`.
 */
export const projectRoutes: FastifyPluginAsyncZod<
  ProjectRoutesOptions
> = async (app, { createProject, listProjects }) => {
  app.post(
    '/companies/:companyId/projects',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Cria um projeto ou abre uma pasta como projeto (Dono/Admin)',
        description:
          'Erros: 403 `forbidden`, 409 `runner_offline` (nenhum runner da pessoa ligado), ' +
          '409 `project_exists` (a pasta já é projeto neste runner; vem o `projectId`).',
        params: companyParams,
        body: createBody,
        response: {
          201: z.object({
            id: z.string(),
            name: z.string(),
            linkRequestId: z.string().nullable(),
          }),
        },
      },
    },
    async (request, reply) => {
      const { name, path, permissions } = request.body
      const created = await createProject.execute({
        ability: request.ability,
        userId: request.person.userId,
        membershipId: request.membershipId,
        companyId: request.params.companyId,
        name,
        ...(path !== undefined && {
          open: {
            path,
            permissions: permissions ?? DEFAULT_PROJECT_PERMISSIONS,
          },
        }),
      })
      return reply.code(201).send(created)
    },
  )

  app.get(
    '/companies/:companyId/projects',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Projetos com a situação de cada um (Membro: só os dele)',
        params: companyParams,
        response: {
          200: z.object({
            projects: z.array(
              z.object({
                id: z.string(),
                name: z.string(),
                path: z.string().nullable(),
                situation,
              }),
            ),
          }),
        },
      },
    },
    async (request) => ({
      projects: await listProjects.execute({
        ability: request.ability,
        companyId: request.params.companyId,
        projectIds: request.person.projectIds,
      }),
    }),
  )
}
