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
import { z } from 'zod'

import type { ApiConfig as AppConfig } from '@capricorn/env/api'

import type { Container } from '../../../config/container.js'
import { errorHandler, TooManyRequestsError } from './error-handler.js'
import { requestLogSerializer } from './log-serializers.js'
import { agentAccess } from './plugins/agent-access.js'
import { authenticate } from './plugins/authenticate.js'
import { authorize } from './plugins/authorize.js'
import { authRoutes } from './routes/auth.routes.js'
import { companyRoutes } from './routes/company.routes.js'
import { healthRoutes } from './routes/health.routes.js'
import { inviteRoutes } from './routes/invite.routes.js'
import { messageRoutes } from './routes/message.routes.js'
import { taskRoutes } from './routes/task.routes.js'

// Mensagens padrão do Zod (campos sem texto próprio) em pt-BR nos 422. A configuração é global
// do Zod: roda uma vez, ao carregar o módulo, e não a cada `buildApp`.
z.config(z.locales.ptBR())

export interface BuildAppOptions {
  readonly config: AppConfig
  readonly container: Container
}

export async function buildApp({
  config,
  container,
}: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: config.logLevel,
      // `token` e `code` na query nunca vão para o log.
      serializers: { req: requestLogSerializer },
    },
    trustProxy:
      typeof config.trustProxy === 'object'
        ? [...config.trustProxy]
        : config.trustProxy,
  })

  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)

  app.setErrorHandler(errorHandler)
  app.addHook('onClose', () => container.close())

  await app.register(helmet)
  // O navegador (apps/web) chama a API direto, com o access token no `Authorization`: sem cookies,
  // então sem CSRF. O CORS só libera as origens do web (CORS_ORIGIN) e o que o axios usa.
  await app.register(cors, {
    origin: [...config.corsOrigins],
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Accept',
      'Accept-Language',
    ],
    // o web mostra quanto falta num 429
    exposedHeaders: ['Retry-After'],
    maxAge: 600,
  })
  // Limite global por IP; as rotas de auth somam os próprios (ver rate-limit.ts).
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    errorResponseBuilder: (_request, context) =>
      new TooManyRequestsError(Math.ceil(context.ttl / 1000)),
  })
  await app.register(sensible)
  await app.register(swagger, {
    openapi: {
      info: { title: 'Capricorn Agent API', version: '0.0.0' },
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        },
      },
    },
    transform: jsonSchemaTransform,
  })
  await app.register(swaggerUi, { routePrefix: '/docs' })

  // Rotas da API num escopo próprio: todas exigem token, salvo `config: { public: true }`.
  // A documentação (/docs) e o 404 ficam fora dele.
  await app.register(async (api) => {
    await api.register(authenticate, {
      authenticateAccessToken: container.auth.authenticateAccessToken,
    })
    await api.register(authorize, { memberships: container.memberships })
    // `/tasks*` e `/messages*` rodam código no host: só e-mails liberados e confirmados.
    await api.register(agentAccess, {
      users: container.users,
      allowedEmails: config.agentAllowedEmails,
    })
    await api.register(healthRoutes)
    await api.register(authRoutes, { auth: container.auth })
    await api.register(companyRoutes, { auth: container.auth })
    await api.register(inviteRoutes, { auth: container.auth })
    await api.register(messageRoutes, { container })
    await api.register(taskRoutes, { container })
  })

  return app
}
