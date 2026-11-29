import type { TaskStatus } from '@capricorn/agents'
import type { FeedRepository, PlanRepository } from '@capricorn/database'

import {
  type FeedAuthors,
  type FeedInput,
  type FeedViewDeps,
  loadFeedAuthors,
} from './feed-view.js'
import { openProjectPlans } from './plan-view.js'

/** Uma thread na coluna "THREADS · {n}" do feed. */
export interface ThreadView {
  id: string
  kind: 'general' | 'task'
  /** A tarefa da thread; `null` na Geral (ou se a tarefa sumiu). */
  task: {
    n: number
    title: string
    status: TaskStatus
    planTitle: string
  } | null
  postCount: number
  lastPost: { by: string; text: string; at: string } | null
}

export interface ListFeedThreadsDeps extends FeedViewDeps {
  readonly feed: Pick<
    FeedRepository,
    'findThread' | 'findOrCreateGeneral' | 'listThreads'
  >
  readonly plans: Pick<PlanRepository, 'listByProject'>
}

/**
 * As threads do feed do projeto: a Geral sempre primeiro (criada na leitura se ainda não existe),
 * depois as das tarefas, da atividade mais recente para a mais antiga. Quem lê o projeto lê o
 * feed; fora do alcance → 404.
 */
export class ListFeedThreads {
  constructor(private readonly deps: ListFeedThreadsDeps) {}

  async execute(input: FeedInput): Promise<{ threads: ThreadView[] }> {
    await openProjectPlans(this.deps, input)
    const general = await this.deps.feed.findOrCreateGeneral(
      input.companyId,
      input.projectId,
    )
    const [summaries, plans, authors] = await Promise.all([
      this.deps.feed.listThreads(input.projectId),
      this.deps.plans.listByProject(input.projectId),
      loadFeedAuthors(this.deps, input.companyId),
    ])
    const tasks = new Map(
      plans.flatMap((plan) =>
        plan.tasks.map((task) => [task.id, { task, plan }] as const),
      ),
    )
    const ordered = [
      summaries.find((s) => s.id === general.id)!,
      ...summaries.filter((s) => s.id !== general.id),
    ]
    const threads: ThreadView[] = []
    for (const summary of ordered) {
      const found =
        summary.taskId === null ? undefined : tasks.get(summary.taskId)
      threads.push({
        id: summary.id,
        kind: summary.taskId === null ? 'general' : 'task',
        task: found
          ? {
              n: found.task.n,
              title: found.task.title,
              status: found.task.status,
              planTitle: found.plan.title,
            }
          : null,
        postCount: summary.postCount,
        lastPost: await lastPostOf(authors, summary.lastPost),
      })
    }
    return { threads }
  }
}

async function lastPostOf(
  authors: FeedAuthors,
  post: Parameters<FeedAuthors['nameOf']>[0] | null,
): Promise<ThreadView['lastPost']> {
  if (!post) return null
  return {
    by: await authors.nameOf(post),
    text: post.text,
    at: post.createdAt.toISOString(),
  }
}
