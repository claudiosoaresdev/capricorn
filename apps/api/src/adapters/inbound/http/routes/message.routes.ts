import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import type { Container } from '../../../../config/container.js'
import { bearerSecurity } from './schemas.js'

export const messageRoutes: FastifyPluginAsyncZod<{
  container: Container
}> = async (app, { container }) => {
  app.post(
    '/messages',
    {
      schema: {
        tags: ['messages'],
        security: bearerSecurity,
        body: z.object({ text: z.string().min(1) }),
        response: { 200: z.object({ reply: z.string() }) },
      },
    },
    async (request) => ({
      reply: await container.handleMessage.execute({ text: request.body.text }),
    }),
  )
}
