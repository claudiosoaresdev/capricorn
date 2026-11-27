import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import type { CreateProject } from '../../../../application/use-cases/create-project.use-case.js'
import { bearerSecurity, idParam, nameField } from './schemas.js'

const tags = ['projects']

/**
 * Projetos da empresa. A pasta de cada um fica no computador: o runner liga projeto → pasta no
 * `runner.hello` (gateway em `/runners/connect`).
 */
export const projectRoutes: FastifyPluginAsyncZod<{
  createProject: Pick<CreateProject, 'execute'>
}> = async (app, { createProject }) => {
  app.post(
    '/companies/:companyId/projects',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Cria um projeto (Dono/Admin)',
        params: z.object({ companyId: idParam }),
        body: z.object({ name: nameField }),
        response: { 201: z.object({ id: z.string(), name: z.string() }) },
      },
    },
    async (request, reply) => {
      const created = await createProject.execute({
        ability: request.ability,
        companyId: request.params.companyId,
        name: request.body.name,
      })
      return reply.code(201).send(created)
    },
  )
}
