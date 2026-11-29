import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import {
  capriMentionable,
  feedPost,
  generalThread,
} from '@/testing/feed-fixtures'

import {
  listFeedPosts,
  listFeedThreads,
  listMentionables,
  postToFeed,
} from './feed.service'

vi.mock('@/lib/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}))
const get = vi.mocked(api.get)
const post = vi.mocked(api.post)

const base = '/companies/c%201/projects/p1/feed'

describe('feed.service', () => {
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
  })

  it('lista as threads do projeto', async () => {
    get.mockResolvedValueOnce({ data: { threads: [generalThread()] } })
    await expect(listFeedThreads('c 1', 'p1')).resolves.toEqual([
      generalThread(),
    ])
    expect(get).toHaveBeenCalledWith(`${base}/threads`)
  })

  it('lista os posts: sem cursor os mais novos; com cursor (data, id) os seguintes', async () => {
    const responding = [
      { agentId: 'vex', agentName: 'Vex', state: 'waiting', summary: null },
    ]
    get.mockResolvedValue({ data: { posts: [feedPost()], responding } })
    await expect(listFeedPosts('c 1', 'p1', 'th 1')).resolves.toEqual({
      posts: [feedPost()],
      responding,
    })
    expect(get).toHaveBeenCalledWith(`${base}/threads/th%201/posts`, {
      params: {},
    })
    await listFeedPosts('c 1', 'p1', 'th1', {
      after: '2026-11-29T18:24:00.000Z',
      afterId: 'po1',
    })
    expect(get).toHaveBeenLastCalledWith(`${base}/threads/th1/posts`, {
      params: { after: '2026-11-29T18:24:00.000Z', afterId: 'po1' },
    })
  })

  it('posta na thread e devolve os mencionados', async () => {
    const result = { post: feedPost(), mentioned: [] }
    post.mockResolvedValueOnce({ data: result })
    await expect(postToFeed('c 1', 'p1', 'th1', '@Vex oi')).resolves.toEqual(
      result,
    )
    expect(post).toHaveBeenCalledWith(`${base}/threads/th1/posts`, {
      text: '@Vex oi',
    })
  })

  it('lista quem dá para mencionar', async () => {
    get.mockResolvedValueOnce({ data: { agents: [capriMentionable] } })
    await expect(listMentionables('c 1', 'p1')).resolves.toEqual([
      capriMentionable,
    ])
    expect(get).toHaveBeenCalledWith(`${base}/mentionables`)
  })
})
