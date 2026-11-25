import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import sensible from '@fastify/sensible'
import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import Fastify, { type FastifyInstance } from 'fastify'
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod'

import type { Container } from '../../../config/container.js'
import type { AppConfig } from '../../../config/env.js'
import { errorHandler } from './error-handler.js'
import {
  authenticate,
  type AuthenticateOptions,
} from './plugins/authenticate.js'
import { authorize, type AuthorizeOptions } from './plugins/authorize.js'
import { healthRoutes } from './routes/health.routes.js'
import { messageRoutes } from './routes/message.routes.js'
import { taskRoutes } from './routes/task.routes.js'

export interface BuildAppOptions {
  readonly config: AppConfig
  readonly container: Container
  /** O que os plugins `authenticate` e `authorize` consultam a cada requisição. */
  readonly auth: AuthenticateOptions & AuthorizeOptions
}

export async function buildApp({
  config,
  container,
  auth,
}: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: config.logLevel },
    trustProxy: config.trustProxy,
  })

  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)

  app.setErrorHandler(errorHandler)

  await app.register(helmet)
  await app.register(cors, { origin: [...config.corsOrigins] })
  await app.register(rateLimit, { max: 100, timeWindow: '1 minute' })
  await app.register(sensible)
  await app.register(swagger, {
    openapi: { info: { title: 'Capricorn Agent API', version: '0.0.0' } },
    transform: jsonSchemaTransform,
  })
  await app.register(swaggerUi, { routePrefix: '/docs' })

  // Rotas da API num escopo próprio: todas exigem token, salvo `config: { public: true }`.
  // A documentação (/docs) e o 404 ficam fora dele.
  await app.register(async (api) => {
    await api.register(authenticate, auth)
    await api.register(authorize, auth)
    await api.register(healthRoutes)
    await api.register(messageRoutes, { container })
    await api.register(taskRoutes, { container })
  })

  return app
}
