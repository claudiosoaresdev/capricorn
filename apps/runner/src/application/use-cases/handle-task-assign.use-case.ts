import { TASK_ROLE_TOOLS, type TaskAssignCommand } from '@capricorn/agents'

import type { WorkspacePort } from '../ports/outbound/workspace.port.js'
import {
  executeRun,
  type RunExecutionDeps,
  type RunSideChunk,
} from '../run-execution.js'

export interface HandleTaskAssignDeps extends RunExecutionDeps {
  readonly workspace: WorkspacePort
}

/**
 * Executa um passo de plano (ou a resposta numa thread, `reply`) com o ciclo de {@link executeRun}.
 *
 * - Pasta: a worktree do plano (`workspace.ensure`) quando o comando traz `workspace`; senão, a do projeto.
 *   Sem git (ou worktree que não dá para criar), termina `failed` com a mensagem do `WorkspaceError`.
 *   As permissões do comando e as regras do `.env` valem na worktree como no chat.
 * - Tools: só as da função, `TASK_ROLE_TOOLS[role]`; o que sair de outra tool é ignorado.
 * - Eventos fora do `seq`, antes do `run.finished`: `feed` → `feed.post`, `subtasks` → `task.subtasks` e
 *   `completion` → `task.complete` (os dois com o `taskId` do comando; sem `taskId`, ignorados) e `profile` →
 *   `agent.profile`.
 * - Reenvio (Review Focus 1): um `runId` que está rodando ou que este processo já terminou não roda de
 *   novo; `execute` resolve na hora e o link manda o `ack`.
 */
export class HandleTaskAssign {
  constructor(private readonly deps: HandleTaskAssignDeps) {}

  execute(command: TaskAssignCommand): Promise<void> {
    const {
      runId,
      projectId,
      agentId,
      taskId,
      role,
      prompt,
      agent,
      permissions,
      workspace,
      resumeSessionId,
      squadMembers,
    } = command.payload
    if (this.deps.runs.known(runId)) return Promise.resolve()
    const { link } = this.deps
    const tools = TASK_ROLE_TOOLS[role]
    const onChunk = (chunk: RunSideChunk) => {
      if (chunk.kind === 'profile') {
        link.send({
          type: 'agent.profile',
          runId,
          agentId,
          profile: chunk.profile,
        })
      } else if (chunk.kind === 'feed' && tools.includes('feed_post')) {
        link.send({ type: 'feed.post', runId, agentId, ...chunk.post })
      } else if (
        chunk.kind === 'subtasks' &&
        tools.includes('assign_subtasks') &&
        taskId !== null
      ) {
        link.send({
          type: 'task.subtasks',
          runId,
          taskId,
          subtasks: chunk.subtasks,
        })
      } else if (
        chunk.kind === 'completion' &&
        tools.includes('complete_task') &&
        taskId !== null
      ) {
        link.send({
          type: 'task.complete',
          runId,
          taskId,
          outcome: chunk.outcome,
          note: chunk.note,
        })
      }
      // `plan` e `approval` não são de tarefa de plano: ignorados
    }
    return executeRun(this.deps, {
      runId,
      agentId,
      projectId,
      permissions,
      cwd: (projectPath) =>
        workspace === null
          ? Promise.resolve(projectPath)
          : this.deps.workspace.ensure({
              projectPath,
              projectId,
              slug: workspace.slug,
              branch: workspace.branch,
            }),
      brainInput: {
        agentId,
        brief: agent,
        text: prompt,
        history: [],
        tools,
        squadMembers,
        squads: [],
        resumeSessionId,
      },
      onChunk,
    })
  }
}
