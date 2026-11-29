import { FEED_PAGE_SIZE } from '@capricorn/agents'
import type { FeedRepository } from '@capricorn/database'

import {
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
}

export interface ListFeedPostsDeps extends FeedViewDeps {
  readonly feed: Pick<FeedRepository, 'findThread' | 'listPosts'>
}

/**
 * Os posts de uma thread, mais antigos primeiro, até `FEED_PAGE_SIZE`: sem `after`, os mais novos;
 * com `after`, os primeiros depois dessa data. Projeto fora do alcance ou thread de outro
 * projeto → 404.
 */
export class ListFeedPosts {
  constructor(private readonly deps: ListFeedPostsDeps) {}

  async execute(input: ListFeedPostsInput): Promise<{ posts: PostView[] }> {
    const thread = await openThread(this.deps, input)
    const [posts, authors] = await Promise.all([
      this.deps.feed.listPosts(thread.id, {
        after: input.after,
        limit: FEED_PAGE_SIZE,
      }),
      loadFeedAuthors(this.deps, input.companyId),
    ])
    return { posts: await presentPosts(authors, posts) }
  }
}
