import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import {
  AGENT_MODELS,
  HIRING_SECTORS,
  memoryProfileSchema,
  personalitySchema,
  type Sector,
} from '@capricorn/agents'

import type { AgentDetail } from '../../../../application/use-cases/agent-detail.js'
import type { CreateRole } from '../../../../application/use-cases/create-role.use-case.js'
import type { DrawHire } from '../../../../application/use-cases/draw-hire.use-case.js'
import type { GetAgent } from '../../../../application/use-cases/get-agent.use-case.js'
import type { HireAgent } from '../../../../application/use-cases/hire-agent.use-case.js'
import type { ListAgentEvents } from '../../../../application/use-cases/list-agent-events.use-case.js'
import type { ListAgentHistory } from '../../../../application/use-cases/list-agent-history.use-case.js'
import type { ListRoles } from '../../../../application/use-cases/list-roles.use-case.js'
import type { ListTeams } from '../../../../application/use-cases/list-teams.use-case.js'
import type { UpdateAgent } from '../../../../application/use-cases/update-agent.use-case.js'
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

const modelId = z.enum(AGENT_MODELS.map((m) => m.id) as [string, ...string[]])

const agentParams = z.object({ companyId: idParam, agentId: idParam })

const errorBody = <Code extends string>(codes: [Code, ...Code[]]) =>
  z.object({ code: z.enum(codes), message: z.string() })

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

const agentDetail = z.object({
  id: z.string(),
  name: z.string(),
  iconFace,
  iconScheme,
  rank,
  rankLocked: z.boolean(),
  role: z
    .object({
      id: z.string(),
      title: z.string(),
      sector: z.enum(SECTORS),
      summary: z.string(),
      responsibilities: z.array(z.string()),
      canLeadSquad: z.boolean(),
    })
    .nullable(),
  squad: z.object({ id: z.string(), name: z.string() }).nullable(),
  personality: personalitySchema.nullable(),
  modelId,
  workModelId: modelId,
  models: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      cliAlias: z.enum(['haiku', 'sonnet', 'opus']),
      minRank: rank,
      locked: z.boolean(),
    }),
  ),
  score: z.null(),
  tasksDone: z.literal(0),
  hiredAt: z.string(),
  hiredBy: z.object({ name: z.string() }).nullable(),
  memory: z.object({
    profile: memoryProfileSchema,
    updatedAt: z.string().nullable(),
  }),
  canEdit: z.boolean(),
})

/** Datas da ficha em ISO, como o resto da API. */
const detailJson = (detail: AgentDetail) => ({
  ...detail,
  hiredAt: detail.hiredAt.toISOString(),
  memory: {
    profile: detail.memory.profile,
    updatedAt: detail.memory.updatedAt?.toISOString() ?? null,
  },
})

const agentPatchBody = z.object({
  name: text('o nome', 40).optional(),
  personality: personalitySchema.optional(),
  modelId: modelId.optional(),
  workModelId: modelId.optional(),
})

export interface AgentRoutesOptions {
  readonly listRoles: Pick<ListRoles, 'execute'>
  readonly createRole: Pick<CreateRole, 'execute'>
  readonly drawHire: Pick<DrawHire, 'execute'>
  readonly listTeams: Pick<ListTeams, 'execute'>
  readonly hireAgent: Pick<HireAgent, 'execute'>
  readonly getAgent: Pick<GetAgent, 'execute'>
  readonly updateAgent: Pick<UpdateAgent, 'execute'>
  readonly listAgentHistory: Pick<ListAgentHistory, 'execute'>
  readonly listAgentEvents: Pick<ListAgentEvents, 'execute'>
}

/**
 * Contratação de agentes: funções (catálogo + da empresa), sorteio de nome/rosto/personalidade
 * (não grava nada), equipes com squads e líderes, a contratação e a ficha do agente (com o
 * histórico de chats e a linha do tempo). Ler é de qualquer vínculo; criar, sortear, contratar e
 * editar a ficha são de Dono e Admin.
 */
export const agentRoutes: FastifyPluginAsyncZod<AgentRoutesOptions> = async (
  app,
  {
    listRoles,
    createRole,
    drawHire,
    listTeams,
    hireAgent,
    getAgent,
    updateAgent,
    listAgentHistory,
    listAgentEvents,
  },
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
            modelId,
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

  app.get(
    '/companies/:companyId/agents/:agentId',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Ficha do agente (`canEdit` diz se a pessoa edita)',
        params: agentParams,
        response: { 200: agentDetail },
      },
    },
    async (request) =>
      detailJson(
        await getAgent.execute({
          ability: request.ability,
          companyId: request.params.companyId,
          agentId: request.params.agentId,
        }),
      ),
  )

  app.patch(
    '/companies/:companyId/agents/:agentId',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Edita nome, personalidade e modelos do agente (Dono/Admin); devolve a ficha nova',
        description:
          'Erros: 403 `forbidden` (membro), 409 `name_taken`, 422 `name_fixed` (renomear a Capri), 422 `model_above_rank`.',
        params: agentParams,
        body: agentPatchBody,
        response: {
          200: agentDetail,
          409: errorBody(['name_taken']).describe(
            'Nome de agente em uso ou reservado.',
          ),
        },
      },
    },
    async (request) =>
      detailJson(
        await updateAgent.execute({
          ability: request.ability,
          companyId: request.params.companyId,
          userId: request.person.userId,
          agentId: request.params.agentId,
          patch: request.body,
        }),
      ),
  )

  app.get(
    '/companies/:companyId/agents/:agentId/history',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Chats do agente, do mais recente ao mais antigo (membro: só dos projetos dele)',
        params: agentParams,
        querystring: z.object({
          limit: z.coerce.number().int().min(1).max(50).default(20),
        }),
        response: {
          200: z.object({
            items: z.array(
              z.object({
                chatId: z.string(),
                projectId: z.string(),
                projectName: z.string(),
                personName: z.string(),
                lastMessage: z.string(),
                at: z.string(),
              }),
            ),
          }),
        },
      },
    },
    async (request) => {
      const items = await listAgentHistory.execute({
        ability: request.ability,
        projectIds: request.person.projectIds,
        companyId: request.params.companyId,
        agentId: request.params.agentId,
        limit: request.query.limit,
      })
      return {
        items: items.map((item) => ({ ...item, at: item.at.toISOString() })),
      }
    },
  )

  app.get(
    '/companies/:companyId/agents/:agentId/events',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Linha do tempo do agente (eventos de auditoria), do mais novo ao mais antigo',
        params: agentParams,
        querystring: z.object({
          limit: z.coerce.number().int().min(1).max(100).default(50),
        }),
        response: {
          200: z.object({
            items: z.array(
              z.object({
                action: z.string(),
                actorName: z.string().nullable(),
                at: z.string(),
                metadata: z.record(z.string(), z.unknown()).nullable(),
              }),
            ),
          }),
        },
      },
    },
    async (request) => {
      const items = await listAgentEvents.execute({
        companyId: request.params.companyId,
        agentId: request.params.agentId,
        limit: request.query.limit,
      })
      return {
        items: items.map((item) => ({ ...item, at: item.at.toISOString() })),
      }
    },
  )
}
