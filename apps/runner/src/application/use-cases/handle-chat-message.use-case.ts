import type { ChatMessageCommand } from '@capricorn/agents'

import {
  executeRun,
  type RunExecutionDeps,
  type RunSideChunk,
} from '../run-execution.js'

export { PROJECT_NOT_HERE, REPLY_FAILED } from '../run-execution.js'

export type HandleChatMessageDeps = RunExecutionDeps

/**
 * Responde uma mensagem do chat em stream para a nuvem, na pasta do projeto. O ciclo
 * (`run.started` → `run.finished`, vaga por agente, login, permissões, cancelar e desligar) é o
 * de {@link executeRun}.
 * Cada perfil da memória que o agente atualizar (`update_profile`) sai como `agent.profile`
 * pelo mesmo outbox (com ack e reenvio), antes do `run.finished`; cada pedido de contratação da Capri
 * (`propose_hire`) sai igual, como `approval.requested`, e o plano dela (`propose_plan`, só com
 * `brief.planning`) como `plan.proposed`.
 */
export class HandleChatMessage {
  constructor(private readonly deps: HandleChatMessageDeps) {}

  execute(command: ChatMessageCommand): Promise<void> {
    const { runId, projectId, agentId, permissions, text, history, agent } =
      command.payload
    const { link } = this.deps
    const onChunk = (chunk: RunSideChunk) => {
      if (chunk.kind === 'profile') {
        link.send({
          type: 'agent.profile',
          runId,
          agentId,
          profile: chunk.profile,
        })
      } else if (chunk.kind === 'approval') {
        // pedido do Sua vez
        link.send({
          type: 'approval.requested',
          runId,
          agentId,
          kind: 'hire',
          request: chunk.proposal,
        })
      } else if (chunk.kind === 'plan') {
        // o rascunho do plano da Capri
        link.send({
          type: 'plan.proposed',
          runId,
          agentId,
          plan: chunk.proposal,
        })
      }
      // `feed`, `subtasks` e `completion` só existem no `task.assign`: o chat não dá essas tools
    }
    return executeRun(this.deps, {
      runId,
      agentId,
      projectId,
      permissions,
      cwd: (projectPath) => Promise.resolve(projectPath),
      brainInput: {
        agentId,
        brief: agent,
        text,
        history,
        // no chat, só a Capri que pode planejar (`planning`) propõe plano; tarefas de plano vêm pelo `task.assign`
        tools: agent.planning === undefined ? [] : ['propose_plan'],
        squadMembers: [],
        squads: (agent.planning?.squads ?? []).map(({ id }) => ({ id })),
        resumeSessionId: null,
      },
      onChunk,
    })
  }
}
