import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import {
  RUNNER_REQUEST_KINDS,
  RUNNER_REQUEST_STATUSES,
} from '@capricorn/agents'

import type { CreateRunnerRequest } from '../../../../application/use-cases/create-runner-request.use-case.js'
import type { GetMyRunner } from '../../../../application/use-cases/get-my-runner.use-case.js'
import type { GetRunnerRequest } from '../../../../application/use-cases/get-runner-request.use-case.js'
import { bearerSecurity, idParam } from './schemas.js'

// parte de abrir um projeto pela interface
const tags = ['projects']

/** Limite do caminho da pasta pedido ao runner. */
const PATH_MAX_CHARS = 1024

const pathField = z
  .string({ error: 'Informe o caminho da pasta.' })
  .min(1, { error: 'Informe o caminho da pasta.' })
  .max(PATH_MAX_CHARS, { error: `Use até ${PATH_MAX_CHARS} caracteres.` })

const companyParams = z.object({ companyId: idParam })

const requestBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('pick') }),
  z.object({ kind: z.literal('inspect'), path: pathField }),
])

const requestView = z.object({
  id: z.string(),
  kind: z.enum(RUNNER_REQUEST_KINDS),
  status: z.enum(RUNNER_REQUEST_STATUSES),
  result: z.unknown(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
})

export interface RunnerRequestRoutesOptions {
  readonly getMyRunner: Pick<GetMyRunner, 'execute'>
  readonly createRunnerRequest: Pick<CreateRunnerRequest, 'execute'>
  readonly getRunnerRequest: Pick<GetRunnerRequest, 'execute'>
}

/**
 * Janela "Abrir projeto": a web pede ao runner ligado da pessoa (o navegador não conhece os
 * caminhos do disco) e consulta a resposta a cada 1 s. Só Dono e Admin.
 */
export const runnerRequestRoutes: FastifyPluginAsyncZod<
  RunnerRequestRoutesOptions
> = async (app, { getMyRunner, createRunnerRequest, getRunnerRequest }) => {
  app.get(
    '/companies/:companyId/runner',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'O runner ligado da pessoa neste computador (ou null)',
        description: 'Erros: 403 `forbidden` (Membro não abre projetos).',
        params: companyParams,
        response: {
          200: z.object({
            runner: z
              .object({
                id: z.string(),
                name: z.string(),
                online: z.literal(true),
              })
              .nullable(),
          }),
        },
      },
    },
    async (request) => ({
      runner: await getMyRunner.execute({
        ability: request.ability,
        userId: request.person.userId,
        companyId: request.params.companyId,
      }),
    }),
  )

  app.post(
    '/companies/:companyId/runner/requests',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Pede ao runner que abra o seletor de pastas (`pick`) ou leia uma pasta (`inspect`)',
        description:
          'A resposta chega depois: consulte `GET /companies/:companyId/runner/requests/:requestId`. Erros: 403 `forbidden` (Membro), 409 `runner_offline` (nenhum runner da pessoa ligado).',
        params: companyParams,
        body: requestBody,
        response: { 202: z.object({ id: z.string() }) },
      },
    },
    async (request, reply) => {
      const created = await createRunnerRequest.execute({
        ability: request.ability,
        userId: request.person.userId,
        companyId: request.params.companyId,
        request: request.body,
      })
      return reply.code(202).send(created)
    },
  )

  app.get(
    '/companies/:companyId/runner/requests/:requestId',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Situação do pedido ao runner (`pending` depois do prazo sai `expired`)',
        description:
          'Erros: 404 `not_found` (pedido inexistente, de outra pessoa ou de outra empresa).',
        params: z.object({ companyId: idParam, requestId: idParam }),
        response: { 200: requestView },
      },
    },
    async (request) =>
      getRunnerRequest.execute({
        userId: request.person.userId,
        companyId: request.params.companyId,
        id: request.params.requestId,
      }),
  )
}
