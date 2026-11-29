import type { AgentHiring, ChatMessageCommand } from '@capricorn/agents'
import { RANK_DEFAULT_ACTIONS } from '@capricorn/authz'
import type {
  AgentDetailRecord,
  AgentRoleRepository,
  TeamRepository,
} from '@capricorn/database'

import { ConflictError } from '../errors.js'
import type { AgentRepositories } from '../ports/outbound/agent-repositories.port.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import type { IdGeneratorPort } from '../ports/outbound/id-generator.port.js'
import {
  buildBrief,
  planningOf,
  squadLeaderNameOf,
} from '../services/agent-brief.js'
import {
  type AgentPermissionsDeps,
  permissionsFor,
} from '../services/agent-permissions.js'
import type { RunHub } from '../services/run-hub.js'
import {
  assertCanSpend,
  type SpendingGateDeps,
} from '../services/spending-gate.js'
import {
  type AgentChatAccessDeps,
  type AgentChatInput,
  openAgentChat,
  runnerOfProject,
  type RunnerOfProjectDeps,
} from './agent-chat-access.js'
import {
  type AgentDetailDeps,
  CAPRI_ROLE_ID,
  findCompanyAgent,
  roleOf,
} from './agent-detail.js'
import { listHireableRoles } from './agent-roles.js'
import { loadTeamViews, type TeamView } from './team-view.js'

/** Quantas mensagens anteriores vão no `history` do `chat.message`. */
export const CHAT_HISTORY_SIZE = 20

export const PROJECT_WITHOUT_RUNNER_MESSAGE =
  'Abra este projeto no Capricorn de um computador.'

export interface SendChatMessageDeps
  extends
    AgentChatAccessDeps,
    RunnerOfProjectDeps,
    SpendingGateDeps,
    AgentPermissionsDeps {
  readonly agents: AgentChatAccessDeps['agents'] & AgentDetailDeps['agents']
  readonly agentRoles: AgentDetailDeps['agentRoles'] &
    Pick<AgentRoleRepository, 'listByCompany'>
  readonly teams: Pick<TeamRepository, 'listTree'>
  readonly projects: AgentChatAccessDeps['projects'] &
    AgentPermissionsDeps['projects']
  readonly transaction: AgentRepositories['transaction']
  readonly hub: Pick<RunHub, 'isOnline' | 'send'>
  readonly clock: ClockPort
  readonly ids: IdGeneratorPort
}

export interface SendChatMessageResult {
  readonly messageId: string
  readonly runId: string
  /** `online`: o runner recebeu agora; `offline`: fica na fila até ele voltar. */
  readonly runner: 'online' | 'offline'
}

/**
 * Mensagem da pessoa para um agente (spec 9.1), com o resumo do agente (ficha, função,
 * personalidade e perfil da memória: spec 6.6/6.7) montado na hora. Grava a mensagem
 * (`queued`), a execução (`queued`) e o `chat.message` na fila do runner numa transação só;
 * depois entrega na hora se o runner está ligado. Com o computador desligado a mensagem espera na fila: o runner recebe
 * os comandos pendentes ao reconectar. Projeto sem computador → 409; limite do mês da empresa
 * ou do squad do agente em 100% → 402 (spec 14.2); nos dois casos, sem gravar nada.
 */
export class SendChatMessage {
  constructor(private readonly deps: SendChatMessageDeps) {}

  async execute(
    input: AgentChatInput & { readonly text: string },
  ): Promise<SendChatMessageResult> {
    const { project, agent } = await openAgentChat(this.deps, input)
    const { runnerId } = await runnerOfProject(this.deps, project.id)
    if (runnerId === null) {
      throw new ConflictError(
        'project_without_runner',
        PROJECT_WITHOUT_RUNNER_MESSAGE,
      )
    }
    // o resumo vale como está agora: se a ficha mudar com o comando na fila, vai este
    // sumiu entre a leitura e agora: 404, sem gravar nada
    const detail = await findCompanyAgent(
      this.deps.agents,
      project.companyId,
      agent.id,
    )
    const now = this.deps.clock.now()
    // "Sem crédito": antes de gravar a mensagem, a execução ou o comando
    await assertCanSpend(this.deps, {
      companyId: project.companyId,
      squadId: detail.squadId,
      squadName: detail.squadName,
      now,
    })
    // líder efetivo de agora; a Capri recebe todos os squads para planejar (marco 5)
    const teams = await loadTeamViews(this.deps, project.companyId)
    const brief = buildBrief(
      detail,
      await roleOf(this.deps.agentRoles, detail),
      {
        squadLeaderName: squadLeaderNameOf(teams, detail.squadId),
        hiring: await this.hiringFor(detail, teams),
        ...(detail.roleId === CAPRI_ROLE_ID && { planning: planningOf(teams) }),
      },
    )
    // o nível de cada ação vale como está agora (rank, matriz do projeto e exceções)
    const permissions = await permissionsFor(this.deps, {
      agentId: agent.id,
      rank: detail.rank,
      projectId: project.id,
    })
    const runId = this.deps.ids.next()

    const { messageId, command } = await this.deps.transaction(async (tx) => {
      const chat = await tx.chats.findOrCreate({
        companyId: project.companyId,
        projectId: project.id,
        agentId: agent.id,
        userId: input.userId,
      })
      // as anteriores, sem a nova (ela vai no `text`)
      const previous = await tx.chatMessages.listByChat(
        chat.id,
        CHAT_HISTORY_SIZE,
      )
      await tx.runs.create({
        id: runId,
        companyId: project.companyId,
        projectId: project.id,
        agentId: agent.id,
        chatId: chat.id,
        // o gasto da execução conta para o squad em que o agente está agora
        squadId: detail.squadId,
      })
      const message = await tx.chatMessages.create({
        id: this.deps.ids.next(),
        chatId: chat.id,
        role: 'person',
        text: input.text,
        status: 'queued',
        runId,
        createdAt: now,
      })
      const command: ChatMessageCommand = {
        id: this.deps.ids.next(),
        type: 'chat.message',
        payload: {
          type: 'chat.message',
          runId,
          projectId: project.id,
          agentId: agent.id,
          chatId: chat.id,
          text: input.text,
          // mensagens que falharam (ex.: "Faça login no Claude Code…") não são contexto
          history: previous
            .filter(({ status }) => status !== 'failed')
            .map(({ role, text }) => ({ role, text })),
          agent: brief,
          permissions,
        },
      }
      // na fila antes de enviar: se o runner cair no meio, ele recebe de novo ao reconectar
      await tx.cloudCommands.enqueue({
        id: command.id,
        runnerId,
        type: command.type,
        payload: command.payload,
        createdAt: now,
      })
      return { messageId: message.id, command }
    })

    const sent = this.deps.hub.send(runnerId, command)
    return { messageId, runId, runner: sent ? 'online' : 'offline' }
  }

  /** Funções contratáveis e squads da empresa, só para quem tem a ação `hire` no rank. */
  private async hiringFor(
    detail: AgentDetailRecord,
    teams: readonly TeamView[],
  ): Promise<AgentHiring | undefined> {
    if (!RANK_DEFAULT_ACTIONS[detail.rank].includes('hire')) return undefined
    const roles = await listHireableRoles(
      this.deps.agentRoles,
      detail.companyId,
    )
    return {
      roles: roles.map(({ id, title, sector }) => ({ id, title, sector })),
      squads: teams.flatMap((team) =>
        team.squads.map(({ id, name }) => ({ id, name, sector: team.sector })),
      ),
    }
  }
}
