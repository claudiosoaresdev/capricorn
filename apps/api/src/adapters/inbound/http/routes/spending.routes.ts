import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { type Sector, SECTOR_LABELS } from '@capricorn/agents'

import type { GetSpending } from '../../../../application/use-cases/get-spending.use-case.js'
import type { SetSpendingLimit } from '../../../../application/use-cases/set-spending-limit.use-case.js'
import { bearerSecurity, idParam } from './schemas.js'

const tags = ['spending']

const SECTORS = Object.keys(SECTOR_LABELS) as [Sector, ...Sector[]]
const state = z.enum(['unlimited', 'ok', 'warning', 'exhausted'])

/** Faixa do limite (spec 14.2): de US$ 0,01 a US$ 1.000.000, em centavos. */
const LIMIT_MIN_USD = 0.01
const LIMIT_MAX_USD = 1_000_000

/** No máximo 2 casas: `n * 100` inteiro, com folga para o erro do ponto flutuante (0,29 * 100). */
const hasCents = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6

const limitBody = z.object({
  amountUsd: z
    .number({ error: 'Informe o valor em US$ (ou null para tirar o limite).' })
    .min(LIMIT_MIN_USD, { error: 'Use no mínimo US$ 0,01.' })
    .max(LIMIT_MAX_USD, { error: 'Use no máximo US$ 1.000.000.' })
    .refine(hasCents, { error: 'Use no máximo 2 casas decimais.' })
    .nullable(),
})

const spendingView = z.object({
  month: z.object({
    label: z.string(),
    startsAt: z.string(),
    renewsAt: z.string(),
    daysLeft: z.number().int(),
  }),
  company: z.object({
    name: z.string(),
    limitUsd: z.number().nullable(),
    spentUsd: z.number(),
    state,
    averagePerDayUsd: z.number(),
  }),
  byKind: z.object({
    models: z.number(),
    claudeCli: z.number(),
    media: z.number(),
  }),
  squads: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      sector: z.enum(SECTORS),
      limitUsd: z.number().nullable(),
      spentUsd: z.number(),
      state,
    }),
  ),
  topAgents: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      iconFace: z.number().int(),
      iconScheme: z.enum(['a', 'b']),
      spentUsd: z.number(),
    }),
  ),
})

const SET_LIMIT_ERRORS =
  'Corpo `{ amountUsd }`: de 0,01 a 1.000.000, no máximo 2 casas; `null` tira o limite. Erros: 403 `forbidden` (só Dono ou Admin), 422 `invalid_request` (valor fora da faixa ou com mais de 2 casas).'

export interface SpendingRoutesOptions {
  readonly getSpending: Pick<GetSpending, 'execute'>
  readonly setSpendingLimit: Pick<SetSpendingLimit, 'execute'>
}

/**
 * Limites do mês (spec 14.2): quanto a empresa e cada squad gastaram e quanto podem gastar. Ler
 * é de qualquer pessoa da empresa; mudar, de Dono e Admin. Em 100% os agentes param (402).
 */
export const spendingRoutes: FastifyPluginAsyncZod<
  SpendingRoutesOptions
> = async (app, { getSpending, setSpendingLimit }) => {
  app.get(
    '/companies/:companyId/spending',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Gasto e limites do mês: empresa, squads e quem mais gastou (no fuso da empresa)',
        params: z.object({ companyId: idParam }),
        response: { 200: spendingView },
      },
    },
    async (request) =>
      getSpending.execute({ companyId: request.params.companyId }),
  )

  app.put(
    '/companies/:companyId/spending/limit',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Muda (ou tira) o limite do mês da empresa',
        description: SET_LIMIT_ERRORS,
        params: z.object({ companyId: idParam }),
        body: limitBody,
        response: { 200: spendingView },
      },
    },
    async (request) =>
      setSpendingLimit.execute({
        ability: request.ability,
        userId: request.person.userId,
        companyId: request.params.companyId,
        squadId: null,
        amountUsd: request.body.amountUsd,
      }),
  )

  app.put(
    '/companies/:companyId/squads/:squadId/spending/limit',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Muda (ou tira) o limite do mês de um squad (até o limite da empresa)',
        description: `${SET_LIMIT_ERRORS} 404 \`not_found\` (squad de outra empresa), 422 \`limit_above_company\` (acima do limite da empresa).`,
        params: z.object({ companyId: idParam, squadId: idParam }),
        body: limitBody,
        response: { 200: spendingView },
      },
    },
    async (request) =>
      setSpendingLimit.execute({
        ability: request.ability,
        userId: request.person.userId,
        companyId: request.params.companyId,
        squadId: request.params.squadId,
        amountUsd: request.body.amountUsd,
      }),
  )
}
