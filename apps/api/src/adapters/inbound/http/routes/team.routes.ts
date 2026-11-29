import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'

import { HIRING_SECTORS, type Sector } from '@capricorn/agents'

import type { CreateSquad } from '../../../../application/use-cases/create-squad.use-case.js'
import type { CreateTeam } from '../../../../application/use-cases/create-team.use-case.js'
import type { ListTeams } from '../../../../application/use-cases/list-teams.use-case.js'
import type { SetSquadLeader } from '../../../../application/use-cases/set-squad-leader.use-case.js'
import type {
  AgentCard,
  TeamView,
} from '../../../../application/use-cases/team-view.js'
import { bearerSecurity, idParam } from './schemas.js'

const tags = ['agents']

const companyParams = z.object({ companyId: idParam })
const squadParams = z.object({ companyId: idParam, squadId: idParam })

const SECTORS = [
  'technology',
  'marketing',
  'finance',
  'hr',
  'product',
  'board',
] as const satisfies readonly Sector[]
const RANKS = ['recruit', 'operator', 'specialist', 'elite', 'legend'] as const
const rank = z.enum(RANKS)

const agentCard = z.object({
  id: z.string(),
  name: z.string(),
  rank,
  iconFace: z.number().int().min(1).max(16),
  iconScheme: z.enum(['a', 'b']),
  roleTitle: z.string().nullable(),
  canLeadSquad: z.boolean().describe('A função lidera squad.'),
  hiredAt: z.string(),
  status: z
    .enum(['working', 'idle', 'new'])
    .describe('Rodando algo, parado ou novo (nunca rodou nada).'),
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
      leaderMode: z.enum(['auto', 'manual']),
      leaderSetByName: z.string().nullable(),
      createdByName: z
        .string()
        .nullable()
        .describe('Quem criou o squad; `null` é a Capri.'),
      createdAt: z.string(),
      agents: z.array(agentCard),
      waitingTasks: z
        .number()
        .int()
        .optional()
        .describe(
          'Só na listagem: tarefas de plano "Sem líder" (esperando alguém poder liderar) do squad.',
        ),
    }),
  ),
})

/** Datas em ISO, como o resto da API. */
const cardJson = (agent: AgentCard) => ({
  ...agent,
  hiredAt: agent.hiredAt.toISOString(),
})

const teamJson = (team: TeamView) => ({
  ...team,
  squads: team.squads.map((squad) => ({
    ...squad,
    createdAt: squad.createdAt.toISOString(),
    agents: squad.agents.map(cardJson),
  })),
})

const squadName = z
  .string({ error: 'Informe o nome do squad.' })
  .trim()
  .min(1, { error: 'Informe o nome do squad.' })
  .max(60, { error: 'Use até 60 caracteres.' })

const newSquadBody = z.object({
  teamId: idParam,
  name: squadName,
  memberIds: z.array(idParam).max(20, { error: 'Use até 20 membros.' }),
  monthlyLimitUsd: z
    .number()
    .positive({ error: 'O limite precisa ser maior que zero.' })
    .nullable(),
})

const leaderBody = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('auto') }),
  z.object({ mode: z.literal('manual'), agentId: idParam }),
])

export interface TeamRoutesOptions {
  readonly listTeams: Pick<ListTeams, 'execute'>
  readonly createTeam: Pick<CreateTeam, 'execute'>
  readonly createSquad: Pick<CreateSquad, 'execute'>
  readonly setSquadLeader: Pick<SetSquadLeader, 'execute'>
}

/**
 * Equipes (uma por setor), squads e líderes. Ler é de qualquer vínculo; criar equipe e squad e
 * trocar o líder são de Dono e Admin (mover um agente de squad é o `PATCH` da ficha).
 */
export const teamRoutes: FastifyPluginAsyncZod<TeamRoutesOptions> = async (
  app,
  { listTeams, createTeam, createSquad, setSquadLeader },
) => {
  app.get(
    '/companies/:companyId/teams',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'A Capri e as equipes, squads (com o líder) e agentes da empresa',
        params: companyParams,
        response: {
          200: z.object({
            capri: agentCard.nullable(),
            teams: z.array(teamView),
          }),
        },
      },
    },
    async (request) => {
      const { capri, teams } = await listTeams.execute({
        companyId: request.params.companyId,
      })
      return { capri: capri && cardJson(capri), teams: teams.map(teamJson) }
    },
  )

  app.post(
    '/companies/:companyId/teams',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary: 'Cria a equipe de um setor (Dono/Admin)',
        description:
          'Erros: 403 `forbidden` (membro), 409 `team_exists` (já há equipe do setor).',
        params: companyParams,
        body: z.object({
          sector: z.enum(HIRING_SECTORS as [Sector, ...Sector[]], {
            error: 'Escolha um setor.',
          }),
        }),
        response: { 201: teamView },
      },
    },
    async (request, reply) => {
      const team = await createTeam.execute({
        ability: request.ability,
        companyId: request.params.companyId,
        userId: request.person.userId,
        sector: request.body.sector,
      })
      return reply.code(201).send(teamJson(team))
    },
  )

  app.post(
    '/companies/:companyId/squads',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Cria um squad na equipe, com os membros e o limite do mês (Dono/Admin)',
        description:
          'Erros: 403 `forbidden` (membro), 404 (equipe ou agente de outra empresa), 409 `squad_name_taken`, 422 `squad_other_team` (membro de outra equipe, sem squad ou a Capri), 422 `limit_above_company`.',
        params: companyParams,
        body: newSquadBody,
        response: { 201: z.object({ id: z.string() }) },
      },
    },
    async (request, reply) => {
      const squad = await createSquad.execute({
        ability: request.ability,
        companyId: request.params.companyId,
        userId: request.person.userId,
        ...request.body,
      })
      return reply.code(201).send(squad)
    },
  )

  app.put(
    '/companies/:companyId/squads/:squadId/leader',
    {
      schema: {
        tags,
        security: bearerSecurity,
        summary:
          'Escolhe o líder do squad à mão ou volta ao automático (Dono/Admin); devolve a equipe',
        description:
          'Erros: 403 `forbidden` (membro), 404 (squad), 422 `not_squad_member`, 422 `role_cannot_lead`.',
        params: squadParams,
        body: leaderBody,
        response: { 200: teamView },
      },
    },
    async (request) =>
      teamJson(
        await setSquadLeader.execute({
          ability: request.ability,
          companyId: request.params.companyId,
          userId: request.person.userId,
          squadId: request.params.squadId,
          choice: request.body,
        }),
      ),
  )
}
