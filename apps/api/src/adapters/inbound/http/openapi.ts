import swagger, { type SwaggerTransform } from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import type { FastifyInstance, FastifySchema } from 'fastify'
import { jsonSchemaTransform } from 'fastify-type-provider-zod'

/** Módulos da API (tag de cada rota), na ordem da documentação. */
export const OPENAPI_TAGS = [
  {
    name: 'auth',
    description:
      'Cadastro, login (senha, código por e-mail, duas etapas), renovação, sessões/aparelhos, senha e pareamento por QR.',
  },
  {
    name: 'companies',
    description:
      'Empresa da pessoa logada: pessoas, papéis e convites. Exige vínculo com a empresa da URL.',
  },
  {
    name: 'projects',
    description:
      'Projetos da empresa (Dono/Admin criam). A pasta de cada um fica no computador, ligada pelo runner.',
  },
  {
    name: 'chat',
    description:
      'Chat direto com um agente num projeto: mensagens, eventos da execução ao vivo (SSE) e cancelamento. A execução roda no runner, no computador da pessoa.',
  },
  {
    name: 'agents',
    description:
      'Contratação de agentes: funções (catálogo e da empresa), sorteio de nome, rosto e personalidade, equipes com squads e líderes. Ler é de qualquer vínculo; criar, sortear e contratar são de Dono/Admin.',
  },
  {
    name: 'invites',
    description:
      'Prévia e aceite de convite (logado só com o token; sem conta, cria a conta e devolve a sessão).',
  },
  { name: 'health', description: 'Saúde do serviço.' },
] as const

const errorBody = (description: string, example: string) => ({
  description,
  type: 'object',
  required: ['code', 'message'],
  properties: {
    code: { type: 'string', examples: [example] },
    message: { type: 'string' },
  },
})

/** Erros `{ code, message }` do error handler (ver error-handler.ts). */
const ERRORS = {
  401: errorBody(
    'Sem token, token inválido/vencido ou sessão encerrada (`invalid_token`, `session_expired`, `session_revoked`).',
    'invalid_token',
  ),
  403: errorBody('Sem permissão para a ação (`forbidden`).', 'forbidden'),
  404: errorBody(
    'Recurso inexistente ou fora do alcance (`not_found`).',
    'not_found',
  ),
  422: {
    ...errorBody(
      'Dados inválidos (`invalid_request`, com `issues` por campo) ou regra de negócio recusada (`weak_password`, `email_not_verified`…).',
      'invalid_request',
    ),
    properties: {
      code: { type: 'string', examples: ['invalid_request'] },
      message: { type: 'string' },
      issues: {
        type: 'array',
        items: {
          type: 'object',
          properties: { path: { type: 'string' }, message: { type: 'string' } },
        },
      },
    },
  },
  429: errorBody(
    'Muitas tentativas (`rate_limited`); o cabeçalho `Retry-After` diz quantos segundos esperar.',
    'rate_limited',
  ),
  500: errorBody('Erro inesperado (`internal_error`).', 'internal_error'),
} as const

type DocumentedSchema = FastifySchema & { security?: unknown }

/** Rotas que passam pelo `authorize` (empresa da URL): podem responder 403. */
const MAY_FORBID = /^\/companies\/:companyId(\/|$)/

/**
 * Códigos de erro de cada rota, pelo que ela tem: token (401), corpo/parâmetros (422),
 * parâmetro na URL (404), empresa (403). Toda rota tem o limite global (429) e 500.
 */
export function errorStatusesFor(
  url: string,
  schema: DocumentedSchema | undefined,
): (keyof typeof ERRORS)[] {
  const statuses: (keyof typeof ERRORS)[] = []
  if (schema?.security) statuses.push(401)
  if (MAY_FORBID.test(url)) statuses.push(403)
  if (url.includes('/:')) statuses.push(404)
  if (schema?.body || schema?.params || schema?.querystring) statuses.push(422)
  statuses.push(429, 500)
  return statuses
}

/**
 * Transformação das rotas para o OpenAPI: os schemas zod viram JSON Schema
 * (`jsonSchemaTransform`) e as respostas de erro de cada rota entram na documentação. Só a
 * documentação muda: a serialização segue com os schemas zod da rota.
 */
export const documentRoute: SwaggerTransform = (input) => {
  const transformed = jsonSchemaTransform(input) as {
    schema: FastifySchema
    url: string
  }
  const response: Record<string, unknown> = {
    ...(transformed.schema.response as Record<string, unknown> | undefined),
  }
  for (const status of errorStatusesFor(input.url, input.schema)) {
    response[String(status)] ??= ERRORS[status]
  }
  return { ...transformed, schema: { ...transformed.schema, response } }
}

/**
 * OpenAPI em `/docs` (UI) e `/docs/json`. Rotas com `security: bearerAuth` pedem
 * `Authorization: Bearer <access token>` (o de `POST /auth/login`).
 */
export async function registerDocs(app: FastifyInstance): Promise<void> {
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'Capricorn API',
        description:
          'API do Capricorn. Erros sempre como `{ code, message }`. Rotas com cadeado exigem `Authorization: Bearer <accessToken>` (JWT de 15 min); renove com `POST /auth/refresh`.',
        version: '0.0.0',
      },
      tags: [...OPENAPI_TAGS],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
            description: 'Access token de `POST /auth/login` (15 min).',
          },
        },
      },
    },
    transform: documentRoute,
  })
  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: { persistAuthorization: false, tryItOutEnabled: false },
  })
}
