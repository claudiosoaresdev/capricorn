import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import type { Container } from '../../../../config/container.js'
import { bearerSecurity } from './schemas.js'

const taskResponse = z.object({
  id: z.string(),
  status: z.enum([
    'pending_approval',
    'running',
    'completed',
    'failed',
    'rejected',
  ]),
  output: z.string().optional(),
})

export const taskRoutes: FastifyPluginAsyncZod<{
  container: Container
}> = async (app, { container }) => {
  app.post(
    '/tasks',
    {
      schema: {
        tags: ['tasks'],
        security: bearerSecurity,
        body: z.object({
          prompt: z.string().min(1),
          allowedTools: z.array(z.string()).default([]),
        }),
        response: { 202: taskResponse },
      },
    },
    async (request, reply) => {
      const task = await container.delegateCodeTask.execute(request.body)
      return reply.code(202).send(task)
    },
  )

  app.post(
    '/tasks/:id/approval',
    {
      schema: {
        tags: ['tasks'],
        security: bearerSecurity,
        params: z.object({ id: z.string().min(1) }),
        body: z.object({ approved: z.boolean() }),
        response: { 200: taskResponse },
      },
    },
    async (request) =>
      container.approveAction.execute({
        taskId: request.params.id,
        approved: request.body.approved,
      }),
  )
}
