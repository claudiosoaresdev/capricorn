import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import sensible from '@fastify/sensible'
import websocket from '@fastify/websocket'
import Fastify, { type FastifyInstance } from 'fastify'
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod'
import { z } from 'zod'

import type { ApiConfig as AppConfig } from '@capricorn/env/api'

import type { Container } from '../../../config/container.js'
import { runnerGateway } from '../ws/runner-gateway.js'
import { errorHandler, TooManyRequestsError } from './error-handler.js'
import { requestLogSerializer } from './log-serializers.js'
import { registerDocs } from './openapi.js'
import { authenticate } from './plugins/authenticate.js'
import { authorize } from './plugins/authorize.js'
import { agentRoutes } from './routes/agent.routes.js'
import { approvalRoutes } from './routes/approval.routes.js'
import { authRoutes } from './routes/auth.routes.js'
import { chatRoutes } from './routes/chat.routes.js'
import { companyRoutes } from './routes/company.routes.js'
import { feedRoutes } from './routes/feed.routes.js'
import { healthRoutes } from './routes/health.routes.js'
import { inviteRoutes } from './routes/invite.routes.js'
import { planRoutes } from './routes/plan.routes.js'
import { projectRoutes } from './routes/project.routes.js'
import { projectPermissionRoutes } from './routes/project-permission.routes.js'
import { runnerRequestRoutes } from './routes/runner-request.routes.js'
import { spendingRoutes } from './routes/spending.routes.js'
import { teamRoutes } from './routes/team.routes.js'

// Mensagens padrão do Zod (campos sem texto próprio) em pt-BR nos 422. A configuração é global
// do Zod: roda uma vez, ao carregar o módulo, e não a cada `buildApp`.
z.config(z.locales.ptBR())

export interface BuildAppOptions {
  readonly config: AppConfig
  readonly container: Container
  /** Intervalo do heartbeat do SSE do chat (padrão 15 s); os testes usam um menor. */
  readonly sseHeartbeatMs?: number
}

export async function buildApp({
  config,
  container,
  sseHeartbeatMs,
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
  // O navegador (apps/web) chama a API direto: o access token vai no `Authorization` e o refresh
  // fica no cookie httpOnly `cap_refresh` (Path=/auth), que só as rotas de auth leem e só aceitam da
  // origem do web (ver session-cookie.ts). O CORS só libera CORS_ORIGIN, com credenciais.
  await app.register(cookie)
  await app.register(cors, {
    origin: [...config.corsOrigins],
    credentials: true,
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
  // Documentação OpenAPI em /docs: ligada fora de produção; em produção só com API_DOCS=true.
  if (config.apiDocs) await registerDocs(app)

  // Rotas da API num escopo próprio: todas exigem token, salvo `config: { public: true }`.
  // A documentação (/docs) e o 404 ficam fora dele.
  await app.register(async (api) => {
    await api.register(authenticate, {
      authenticateAccessToken: container.auth.authenticateAccessToken,
    })
    await api.register(authorize, { memberships: container.memberships })
    await api.register(healthRoutes)
    const cookies = {
      origins: config.corsOrigins,
      secure: config.nodeEnv === 'production',
    }
    await api.register(authRoutes, { auth: container.auth, cookies })
    await api.register(companyRoutes, { auth: container.auth })
    await api.register(inviteRoutes, { auth: container.auth, cookies })
    await api.register(projectRoutes, {
      createProject: container.agents.createProject,
      listProjects: container.agents.listProjects,
    })
    await api.register(projectPermissionRoutes, {
      getProjectPermissions: container.agents.getProjectPermissions,
      revokePermissionException: container.agents.revokePermissionException,
      setPermissionCell: container.agents.setPermissionCell,
      grantPermissionException: container.agents.grantPermissionException,
    })
    await api.register(runnerRequestRoutes, {
      getMyRunner: container.agents.getMyRunner,
      createRunnerRequest: container.agents.createRunnerRequest,
      getRunnerRequest: container.agents.getRunnerRequest,
    })
    await api.register(agentRoutes, {
      listRoles: container.agents.listRoles,
      createRole: container.agents.createRole,
      drawHire: container.agents.drawHire,
      hireAgent: container.agents.hireAgent,
      getAgent: container.agents.getAgent,
      updateAgent: container.agents.updateAgent,
      listAgentHistory: container.agents.listAgentHistory,
      listAgentEvents: container.agents.listAgentEvents,
    })
    await api.register(teamRoutes, {
      listTeams: container.agents.listTeams,
      createTeam: container.agents.createTeam,
      createSquad: container.agents.createSquad,
      setSquadLeader: container.agents.setSquadLeader,
    })
    await api.register(approvalRoutes, {
      listApprovals: container.agents.listApprovals,
      decideApproval: container.agents.decideApproval,
      undoApproval: container.agents.undoApproval,
    })
    await api.register(planRoutes, {
      listPlans: container.agents.listPlans,
      startPlan: container.agents.startPlan,
      cancelPlan: container.agents.cancelPlan,
      resumeTask: container.agents.resumeTask,
      retryTask: container.agents.retryTask,
    })
    await api.register(feedRoutes, {
      listFeedThreads: container.agents.listFeedThreads,
      listFeedPosts: container.agents.listFeedPosts,
      postToFeed: container.agents.postToFeed,
      listMentionables: container.agents.listMentionables,
    })
    await api.register(spendingRoutes, {
      getSpending: container.agents.getSpending,
      setSpendingLimit: container.agents.setSpendingLimit,
    })
    await api.register(chatRoutes, {
      sendChatMessage: container.agents.sendChatMessage,
      listChatMessages: container.agents.listChatMessages,
      cancelRun: container.agents.cancelRun,
      streamRunEvents: container.agents.streamRunEvents,
      heartbeatMs: sseHeartbeatMs,
    })
  })

  // Gateway dos runners (WebSocket): autentica e exige sessão DESKTOP por conta própria, porque
  // recusa fechando o socket (4401) em vez de responder HTTP. A API na nuvem não executa
  // código: a execução é do runner, no computador da pessoa (spec de agentes, 5.1).
  await app.register(websocket, { options: { maxPayload: 1024 * 1024 } })
  await app.register(runnerGateway, {
    authenticateAccessToken: container.auth.authenticateAccessToken,
    sessions: container.sessions,
    registerRunner: container.agents.registerRunner,
    recordRunnerEvent: container.agents.recordRunnerEvent,
    hub: container.agents.runHub,
  })

  return app
}
