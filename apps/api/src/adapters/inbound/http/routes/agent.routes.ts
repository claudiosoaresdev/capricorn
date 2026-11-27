import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import {
  AGENT_MODELS,
  HIRING_SECTORS,
  personalitySchema,
  type Sector,
} from '@capricorn/agents'

import type { CreateRole } from '../../../../application/use-cases/create-role.use-case.js'
import type { DrawHire } from '../../../../application/use-cases/draw-hire.use-case.js'
import type { HireAgent } from '../../../../application/use-cases/hire-agent.use-case.js'
import type { ListRoles } from '../../../../application/use-cases/list-roles.use-case.js'
import type { ListTeams } from '../../../../application/use-cases/list-teams.use-case.js'
import { bearerSecurity, idParam } from './schemas.js'

const tags = ['agents']

const companyParams = z.object({ companyId: idParam })

const SECTORS = [
  'technology',
  'marketing',
  'finance',
  'hr',
  'product',
  'board',
] as const satisfies readonly Sector[]
const RANKS = ['recruit', 'operator', 'specialist', 'elite', 'legend'] as const

/** Texto obrigatório de até `max` caracteres, sem espaços nas pontas. */
const text = (label: string, max: number) =>
  z
    .string({ error: `Informe ${label}.` })
    .trim()
    .min(1, { error: `Informe ${label}.` })
    .max(max, { error: `Use até ${max} caracteres.` })

const shortList = (max: number) => z.array(text('o item', 60)).max(max)

const roleView = z.object({
  id: z.string(),
  sector: z.enum(SECTORS),
  title: z.string(),
  summary: z.string(),
  responsibilities: z.array(z.string()),
  tools: z.array(z.string()),
  starterSkills: z.array(z.string()),
  canLeadSquad: z.boolean(),
  hireable: z.boolean(),
  origin: z.enum(['catalog', 'company']),
})

const iconFace = z.number().int().min(1).max(16)
const iconScheme = z.enum(['a', 'b'])
const rank = z.enum(RANKS)

const agentCard = z.object({
  id: z.string(),
  name: z.string(),
  rank,
  iconFace,
  iconScheme,
  roleTitle: z.string().nullable(),
})

const teamView = z.object({
  id: z.string(),
  sector: z.enum(SECTORS),
  label: z.string(),
  squads: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      leader: z.object({ id: z.string(), name: z.string(), rank }).nullable(),
      agents: z.array(agentCard),
    }),
  ),
})

const newRoleBody = z.object({
  title: text('o título', 60),
  sector: z.enum(HIRING_SECTORS as [Sector, ...Sector[]], {
    error: 'Escolha um setor.',
  }),
  summary: text('o resumo', 140),
  responsibilities: z
    .array(text('a responsabilidade', 140))
    .min(1, { error: 'Informe ao menos uma responsabilidade.' })
    .max(10, { error: 'Use até 10 responsabilidades.' }),
  tools: shortList(30),
  starterSkills: shortList(30),
  canLeadSquad: z.boolean(),
})

const hireBody = z.object({
  roleId: idParam,
  name: text('o nome', 40),
  iconFace,
  iconScheme,
  personality: personalitySchema,
  squad: z
    .union([
      z.object({ id: idParam }),
      z.object({ newName: text('o nome do squad', 40) }),
    ])
    .optional(),
})

export interface AgentRoutesOptions {
  readonly listRoles: Pick<ListRoles, 'execute'>
  readonly createRole: Pick<CreateRole, 'execute'>
  readonly drawHire: Pick<DrawHire, 'execute'>
  readonly listTeams: Pick<ListTeams, 'execute'>
  readonly hireAgent: Pick<HireAgent, 'execute'>
}

/**
 * Contratação de agentes: funções (catálogo + da empresa), sorteio de nome/rosto/personalidade
 * (não grava nada), equipes com squads e líderes, e a contratação. Ler é de qualquer vínculo;
 * criar, sortear e contratar são de Dono e Admin.
 */
export const agentRoutes: FastifyPluginAsyncZod<AgentRoutesOptions> = async (
  app,
  { listRoles, createRole, drawHire, listTeams, hireAgent },
) => {
  app.get(
    '/companies/:companyId/roles',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Funções que dá para contratar (catálogo e da empresa)',
        params: companyParams,
        response: { 200: z.object({ roles: z.array(roleView) }) },
      },
    },
    async (request) => ({
      roles: await listRoles.execute({ companyId: request.params.companyId }),
    }),
  )

  app.post(
    '/companies/:companyId/roles',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Cria uma função própria da empresa (Dono/Admin)',
        params: companyParams,
        body: newRoleBody,
        response: { 201: z.object({ role: roleView }) },
      },
    },
    async (request, reply) => {
      const role = await createRole.execute({
        ability: request.ability,
        companyId: request.params.companyId,
        userId: request.person.userId,
        role: request.body,
      })
      return reply.code(201).send({ role })
    },
  )

  app.post(
    '/companies/:companyId/hires/draw',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Sorteia nome, rosto e personalidade para a função (Dono/Admin). Não grava nada.',
        params: companyParams,
        body: z.object({ roleId: idParam }),
        response: {
          200: z.object({
            name: z.string(),
            iconFace,
            iconScheme,
            personality: personalitySchema,
            reportSample: z.string(),
            modelId: z.enum(
              AGENT_MODELS.map((m) => m.id) as [string, ...string[]],
            ),
          }),
        },
      },
    },
    async (request) =>
      drawHire.execute({
        ability: request.ability,
        companyId: request.params.companyId,
        roleId: request.body.roleId,
      }),
  )

  app.get(
    '/companies/:companyId/teams',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Equipes, squads (com o líder) e agentes da empresa',
        params: companyParams,
        response: { 200: z.object({ teams: z.array(teamView) }) },
      },
    },
    async (request) => ({
      teams: await listTeams.execute({ companyId: request.params.companyId }),
    }),
  )

  app.post(
    '/companies/:companyId/agents',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Contrata o agente (Dono/Admin): nasce recruta, num squad do setor da função ou num novo',
        description:
          'Erros: 422 `squad_required` (sem squad ou squad de outro setor), 409 `name_taken` (nome em uso ou reservado), 409 `squad_name_taken`.',
        params: companyParams,
        body: hireBody,
        response: {
          201: z.object({
            agent: z.object({
              id: z.string(),
              name: z.string(),
              squadId: z.string(),
            }),
          }),
          409: z
            .object({
              code: z.enum(['name_taken', 'squad_name_taken']),
              message: z.string(),
            })
            .describe(
              'Nome de agente em uso ou reservado (`name_taken`), ou nome de squad em uso (`squad_name_taken`).',
            ),
        },
      },
    },
    async (request, reply) => {
      const agent = await hireAgent.execute({
        ability: request.ability,
        companyId: request.params.companyId,
        userId: request.person.userId,
        ...request.body,
      })
      return reply.code(201).send({ agent })
    },
  )
}
