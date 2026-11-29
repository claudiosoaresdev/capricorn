import { extractMentions } from '@capricorn/agents'
import type { FeedRepository } from '@capricorn/database'

import type { AgentRepositories } from '../ports/outbound/agent-repositories.port.js'
import type { ClockPort } from '../ports/outbound/clock.port.js'
import {
  type FeedViewDeps,
  loadFeedAuthors,
  openThread,
  type PostView,
  presentPosts,
  type ThreadInput,
} from './feed-view.js'
import {
  type MentionablesDeps,
  mentionablesOf,
} from './list-mentionables.use-case.js'

export interface PostToFeedInput extends ThreadInput {
  /** Já aparado e com 1 a 4000 caracteres (a rota confere). */
  readonly text: string
}

export interface PostToFeedResult {
  post: PostView
  /** Os agentes mencionados (na ordem do texto): cada um ganha uma resposta no próximo turno. */
  mentioned: { agentId: string; name: string }[]
}

export interface PostToFeedDeps extends FeedViewDeps, MentionablesDeps {
  readonly feed: Pick<FeedRepository, 'findThread'>
  readonly transaction: AgentRepositories['transaction']
  readonly clock: ClockPort
}

/**
 * A pessoa escreve numa thread do feed. Cada `@Nome` da lista do @ (agentes com tarefa no projeto e
 * a Capri) vira uma menção pendente: o varredor leva ao agente quando ele estiver livre, e a
 * resposta volta nesta thread. Nome fora da lista fica só texto. Post e menções numa transação.
 * Quem lê o projeto escreve (como no chat); fora do alcance ou thread de outro projeto → 404.
 */
export class PostToFeed {
  constructor(private readonly deps: PostToFeedDeps) {}

  async execute(input: PostToFeedInput): Promise<PostToFeedResult> {
    const thread = await openThread(this.deps, input)
    const candidates = await mentionablesOf(
      this.deps,
      input.companyId,
      input.projectId,
    )
    const mentioned = extractMentions(input.text, candidates).map((agentId) => {
      const { name } = candidates.find((c) => c.agentId === agentId)!
      return { agentId, name }
    })
    const now = this.deps.clock.now()
    const post = await this.deps.transaction(async (tx) => {
      // sem `eventId`: nunca é repetição, sempre grava
      const created = (await tx.feed.createPost({
        threadId: thread.id,
        type: 'message',
        authorKind: 'person',
        authorUserId: input.userId,
        text: input.text,
        createdAt: now,
      }))!
      await tx.feed.createMentions(
        mentioned.map(({ agentId }) => ({
          postId: created.id,
          threadId: thread.id,
          projectId: input.projectId,
          agentId,
          createdAt: now,
        })),
      )
      return created
    })
    const authors = await loadFeedAuthors(this.deps, input.companyId)
    const [view] = await presentPosts(authors, [post])
    return { post: view!, mentioned }
  }
}
