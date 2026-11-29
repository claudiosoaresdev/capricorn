import type {
  FeedRepository,
  MentionRecord,
  PlanRepository,
  PlanWithTasks,
  RunRepository,
  TaskWithRun,
  UnpostedReply,
} from '@capricorn/database'

import { ConflictError, PaymentRequiredError } from '../errors.js'
import { ROLE_FALLBACK_TITLE } from '../services/agent-brief.js'
import { throwAll } from '../services/round-errors.js'
import {
  assertCanSpend,
  type SpendingGateDeps,
} from '../services/spending-gate.js'
import {
  deliverDispatch,
  prepareDispatch,
  type TaskDispatchDeps,
  writeDispatch,
} from '../services/task-dispatch.js'

export interface DispatchMentionsDeps
  extends TaskDispatchDeps, SpendingGateDeps {
  readonly feed: TaskDispatchDeps['feed'] &
    Pick<
      FeedRepository,
      | 'findThread'
      | 'listPendingMentions'
      | 'listUnpostedReplies'
      | 'createPost'
    >
  readonly runs: TaskDispatchDeps['runs'] &
    Pick<RunRepository, 'listActiveByAgent'>
  readonly plans: Pick<PlanRepository, 'listByProject'>
}

/** As menções já foram levadas por outra execução enquanto esta era montada: desfaz, sem erro. */
class MentionsTaken extends Error {}

/** A linha do sistema quando a resposta não veio (falhou, cancelada ou sem texto). */
export const replyFailedText = (agent: string) =>
  `${agent} não conseguiu responder.`

/**
 * A rodada das menções do feed (no varredor dos planos, depois dele):
 *
 * 1. Cada resposta (`reply`) que terminou e ainda não foi dada vira um post na thread. Concluída com
 *    texto: post do agente com o texto final, `decision` quando a execução levou um pedido de ajuda
 *    (`help_request`) ao líder, senão `message` (post de agente nunca cria menção). Falhou, foi
 *    cancelada ou terminou sem texto: a linha do sistema "{agente} não conseguiu responder.", para
 *    a pessoa não ficar sem resposta. Os dois com `eventId` fixo (não repetem).
 * 2. As menções pendentes, juntas por (agente, thread), viram uma execução `reply` por grupo, com
 *    os últimos posts da thread no pedido. Agente com execução na fila ou rodando espera a próxima
 *    rodada (1 por agente). Projeto sem computador ou sem crédito: a menção espera, em silêncio.
 *    A execução e as menções entregues gravam juntas; o comando sai depois.
 *
 * O erro de um grupo não para os outros; os erros da rodada são relançados no fim.
 */
export class DispatchMentions {
  constructor(private readonly deps: DispatchMentionsDeps) {}

  async execute(): Promise<void> {
    const errors: unknown[] = []
    for (const reply of await this.deps.feed.listUnpostedReplies()) {
      try {
        await this.post(reply)
      } catch (error) {
        errors.push(error)
      }
    }
    for (const group of groupsOf(await this.deps.feed.listPendingMentions())) {
      try {
        await this.deliver(group)
      } catch (error) {
        if (error instanceof MentionsTaken) continue
        // projeto sem computador: a menção espera alguém ligar um
        if (
          error instanceof ConflictError &&
          error.code === 'project_without_runner'
        ) {
          continue
        }
        errors.push(error)
      }
    }
    throwAll(errors, 'falhas ao responder as menções')
  }

  private async post({ run, answersHelpRequest }: UnpostedReply) {
    // agora, não quando terminou: quem consulta com `after` ainda vê o post
    const createdAt = this.deps.clock.now()
    if (run.status !== 'completed' || !/\S/.test(run.resultText ?? '')) {
      const agent = await this.deps.agents.findDetail(run.agentId)
      await this.deps.feed.createPost({
        threadId: run.threadId!,
        type: 'system',
        authorKind: 'system',
        text: replyFailedText(agent?.name ?? ROLE_FALLBACK_TITLE),
        runId: run.id,
        eventId: `reply-failed:${run.id}`,
        createdAt,
      })
      return
    }
    await this.deps.feed.createPost({
      threadId: run.threadId!,
      type: answersHelpRequest ? 'decision' : 'message',
      authorKind: 'agent',
      authorAgentId: run.agentId,
      text: run.resultText!,
      runId: run.id,
      eventId: `reply:${run.id}`,
      createdAt,
    })
  }

  private async deliver(mentions: readonly MentionRecord[]): Promise<void> {
    const { agentId, threadId, projectId } = mentions[0]!
    // 1 execução por agente: ocupado, a resposta entra no próximo turno dele
    if ((await this.deps.runs.listActiveByAgent(agentId)).length > 0) return
    const thread = await this.deps.feed.findThread(threadId)
    if (!thread) return
    let plan: PlanWithTasks | null = null
    let task: TaskWithRun | null = null
    if (thread.taskId !== null) {
      const plans = await this.deps.plans.listByProject(projectId)
      plan =
        plans.find((p) => p.tasks.some((t) => t.id === thread.taskId)) ?? null
      if (!plan) return
      task = plan.tasks.find((t) => t.id === thread.taskId)!
    }
    const prepared = await prepareDispatch(this.deps, {
      projectId,
      plan,
      task,
      threadId,
      role: 'reply',
      agentId,
      resume: false,
      note: null,
    })
    const now = this.deps.clock.now()
    try {
      await assertCanSpend(this.deps, {
        companyId: prepared.companyId,
        squadId: prepared.squadId,
        squadName: null,
        now,
      })
    } catch (error) {
      // sem crédito: a menção espera o limite voltar
      if (error instanceof PaymentRequiredError) return
      throw error
    }
    const ids = mentions.map((m) => m.id)
    await this.deps.transaction(async (tx) => {
      await writeDispatch(tx, prepared, now)
      const marked = await tx.feed.markMentionsDelivered(ids, prepared.runId)
      if (marked !== ids.length) throw new MentionsTaken()
    })
    deliverDispatch(this.deps, prepared)
  }
}

/** As menções pendentes por (agente, thread), na ordem da mais antiga. */
function groupsOf(mentions: readonly MentionRecord[]): MentionRecord[][] {
  const groups = new Map<string, MentionRecord[]>()
  for (const mention of mentions) {
    const key = `${mention.agentId}\u0000${mention.threadId}`
    const group = groups.get(key)
    if (group) group.push(mention)
    else groups.set(key, [mention])
  }
  return [...groups.values()]
}
