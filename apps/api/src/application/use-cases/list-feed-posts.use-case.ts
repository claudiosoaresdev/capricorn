import { FEED_PAGE_SIZE } from '@capricorn/agents'
import type {
  FeedRepository,
  OpenMention,
  RunEventRepository,
} from '@capricorn/database'

import type { ClockPort } from '../ports/outbound/clock.port.js'
import { ROLE_FALLBACK_TITLE } from '../services/agent-brief.js'
import {
  type FeedAuthors,
  type FeedViewDeps,
  loadFeedAuthors,
  openThread,
  type PostView,
  presentPosts,
  type ThreadInput,
} from './feed-view.js'

export interface ListFeedPostsInput extends ThreadInput {
  /** Só os posts depois desta data (a consulta a cada 5 s); sem ela, a última página. */
  readonly after?: Date
  /**
   * Com `after`: o id do último post visto. O cursor vira (data, id) e os posts do mesmo
   * milissegundo depois dele não se perdem. Sem `after`, é ignorado.
   */
  readonly afterId?: string
}

/**
 * Um agente que uma pessoa mencionou na thread e ainda não respondeu: `waiting` (a menção não foi
 * entregue: ele está ocupado em outra coisa ou esperando a vez), `queued` (a resposta está na fila)
 * ou `working` (respondendo; `summary` = a última ferramenta, `null` antes da primeira).
 */
export interface RespondingView {
  agentId: string
  agentName: string
  state: 'waiting' | 'queued' | 'working'
  summary: string | null
}

export interface ListFeedPostsDeps extends FeedViewDeps {
  readonly feed: Pick<
    FeedRepository,
    'findThread' | 'listPosts' | 'listOpenMentions'
  >
  readonly runEvents: Pick<RunEventRepository, 'latestActivity'>
  readonly clock: ClockPort
}

/** Uma menção sem resposta há mais que isso é esquecida: não fica "vai responder" para sempre. */
export const OPEN_MENTION_WINDOW_MS = 24 * 60 * 60 * 1000

/** Do menos ao mais adiantado: com várias menções ao mesmo agente, vale a mais adiantada. */
const STATE_ORDER: readonly RespondingView['state'][] = [
  'waiting',
  'queued',
  'working',
]

/**
 * Os posts de uma thread, mais antigos primeiro, até `FEED_PAGE_SIZE`: sem `after`, os mais novos;
 * com `after`, os primeiros depois dessa data. Projeto fora do alcance ou thread de outro
 * projeto → 404.
 */
export class ListFeedPosts {
  constructor(private readonly deps: ListFeedPostsDeps) {}

  async execute(
    input: ListFeedPostsInput,
  ): Promise<{ posts: PostView[]; responding: RespondingView[] }> {
    const thread = await openThread(this.deps, input)
    const [posts, authors, mentions] = await Promise.all([
      this.deps.feed.listPosts(thread.id, {
        after: input.after,
        afterId: input.afterId,
        limit: FEED_PAGE_SIZE,
      }),
      loadFeedAuthors(this.deps, input.companyId),
      this.deps.feed.listOpenMentions(
        thread.id,
        new Date(this.deps.clock.now().getTime() - OPEN_MENTION_WINDOW_MS),
      ),
    ])
    return {
      posts: await presentPosts(authors, posts),
      responding: await this.responding(authors, mentions),
    }
  }

  /** Um por agente, na ordem da primeira menção ainda sem resposta. */
  private async responding(
    authors: FeedAuthors,
    mentions: readonly OpenMention[],
  ): Promise<RespondingView[]> {
    const best = new Map<string, OpenMention>()
    for (const mention of mentions) {
      const seen = best.get(mention.agentId)
      if (!seen || rank(mention) > rank(seen)) {
        best.set(mention.agentId, mention)
      }
    }
    const running = [...best.values()].flatMap((m) =>
      m.run?.status === 'running' ? [m.run.id] : [],
    )
    const activity = await this.deps.runEvents.latestActivity(running)
    return [...best.values()].map((mention) => ({
      agentId: mention.agentId,
      // quem foi mencionado saiu da empresa: o nome genérico
      agentName: authors.agent(mention.agentId)?.name ?? ROLE_FALLBACK_TITLE,
      state: stateOf(mention),
      summary:
        mention.run === null
          ? null
          : (activity.get(mention.run.id)?.summary ?? null),
    }))
  }
}

function stateOf(mention: OpenMention): RespondingView['state'] {
  if (mention.run === null) return 'waiting'
  return mention.run.status === 'running' ? 'working' : 'queued'
}

const rank = (mention: OpenMention) => STATE_ORDER.indexOf(stateOf(mention))
