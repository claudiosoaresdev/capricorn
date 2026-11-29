import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { FeedPost, FeedResponding } from '@/lib/api/types'
import {
  listFeedPosts,
  listFeedThreads,
  listMentionables,
  postToFeed,
} from '@/services/feed.service'
import {
  capriMentionable,
  feedPost,
  generalThread,
} from '@/testing/feed-fixtures'
import { vex } from '@/testing/plan-fixtures'
import { createHookWrapper } from '@/testing/providers'

import {
  FEED_REFETCH_MS,
  type FeedPostsData,
  feedPostsQueryKey,
  feedThreadsQueryKey,
  keepResponding,
  RESPONDING_GRACE_MS,
  useFeedPosts,
  useFeedResponding,
  useFeedThreads,
  useMentionables,
  usePostToFeed,
} from './use-feed'

vi.mock('@/services/feed.service', () => ({
  listFeedThreads: vi.fn(),
  listFeedPosts: vi.fn(),
  postToFeed: vi.fn(),
  listMentionables: vi.fn(),
}))

/** Uma leitura da thread: os posts e quem está respondendo. */
const page = (posts: FeedPost[], responding: FeedResponding[] = []) => ({
  posts,
  responding,
})

const vexWorking: FeedResponding = {
  agentId: 'vex',
  agentName: 'Vex',
  state: 'working',
  summary: 'Lendo search/sinonimos.json',
}

describe('keepResponding', () => {
  const kept = { ...vexWorking, leftAt: null }

  it('quem está na lista da API vem primeiro, na ordem dela', () => {
    const pip = { ...vexWorking, agentId: 'pip', agentName: 'Pip' }
    expect(keepResponding([], [vexWorking, pip], [], 1000)).toEqual([
      kept,
      { ...pip, leftAt: null },
    ])
  })

  it('quem saiu fica até o post dele chegar ou o prazo passar', () => {
    const left = keepResponding([kept], [], [], 1000)
    expect(left).toEqual([{ ...vexWorking, leftAt: 1000 }])
    // ainda no prazo
    expect(
      keepResponding(left, [], [], 1000 + RESPONDING_GRACE_MS - 1),
    ).toEqual(left)
    // o prazo passou
    expect(keepResponding(left, [], [], 1000 + RESPONDING_GRACE_MS)).toEqual([])
    // o post do agente chegou
    expect(keepResponding(left, [], [feedPost()], 1001)).toEqual([])
    expect(
      keepResponding(
        [kept],
        [],
        [feedPost({ author: { kind: 'agent', agent: null } })],
        1000,
      ),
    ).toEqual([{ ...vexWorking, leftAt: 1000 }])
  })

  it('a linha do sistema "{agente} não conseguiu responder." também tira o agente', () => {
    const failed = feedPost({
      type: 'system',
      author: { kind: 'system' },
      text: 'Vex não conseguiu responder.',
    })
    const other = feedPost({
      type: 'system',
      author: { kind: 'system' },
      text: 'Pip não conseguiu responder.',
    })
    expect(keepResponding([kept], [], [failed], 1000)).toEqual([])
    expect(keepResponding([kept], [], [other], 1000)).toEqual([
      { ...vexWorking, leftAt: 1000 },
    ])
  })

  it('quem volta para a lista da API perde o prazo', () => {
    const left = [{ ...vexWorking, leftAt: 1000 }]
    expect(keepResponding(left, [vexWorking], [], 2000)).toEqual([kept])
  })
})

describe('use-feed', () => {
  beforeEach(() => vi.resetAllMocks())
  afterEach(() => vi.useRealTimers())

  it('useFeedThreads: lista e consulta a cada 5 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.mocked(listFeedThreads)
      .mockResolvedValueOnce([generalThread()])
      .mockResolvedValue([generalThread({ postCount: 1 })])
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useFeedThreads('c1', 'p1'), {
      wrapper,
    })
    await waitFor(() => expect(result.current.data).toEqual([generalThread()]))
    await vi.advanceTimersByTimeAsync(FEED_REFETCH_MS)
    await waitFor(() => expect(result.current.data?.[0]?.postCount).toBe(1))
    expect(listFeedThreads).toHaveBeenCalledWith('c1', 'p1')
  })

  it('useFeedPosts: primeiro os mais novos, depois só os seguintes pelo cursor (data, id), sem repetir', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const first = feedPost({ id: 'a' })
    const second = feedPost({ id: 'b', createdAt: '2026-11-29T21:30:00.000Z' })
    vi.mocked(listFeedPosts)
      .mockResolvedValueOnce(page([first]))
      .mockResolvedValueOnce(page([first, second]))
      .mockResolvedValue(page([]))
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useFeedPosts('c1', 'p1', 'th1'), {
      wrapper,
    })
    await waitFor(() => expect(result.current.data).toEqual([first]))
    expect(listFeedPosts).toHaveBeenNthCalledWith(
      1,
      'c1',
      'p1',
      'th1',
      undefined,
    )
    await vi.advanceTimersByTimeAsync(FEED_REFETCH_MS)
    await waitFor(() => expect(result.current.data).toEqual([first, second]))
    expect(listFeedPosts).toHaveBeenNthCalledWith(2, 'c1', 'p1', 'th1', {
      after: first.createdAt,
      afterId: 'a',
    })
    await vi.advanceTimersByTimeAsync(FEED_REFETCH_MS)
    await waitFor(() => expect(listFeedPosts).toHaveBeenCalledTimes(3))
    expect(listFeedPosts).toHaveBeenLastCalledWith('c1', 'p1', 'th1', {
      after: second.createdAt,
      afterId: 'b',
    })
    expect(result.current.data).toEqual([first, second])
  })

  it('sem empresa, projeto ou thread não pede nada', () => {
    const { wrapper } = createHookWrapper()
    renderHook(() => useFeedThreads(undefined, 'p1'), { wrapper })
    renderHook(() => useFeedThreads('c1', undefined), { wrapper })
    renderHook(() => useFeedPosts('c1', 'p1', undefined), { wrapper })
    renderHook(() => useFeedPosts(undefined, undefined, 'th1'), { wrapper })
    renderHook(() => useMentionables(undefined, 'p1'), { wrapper })
    renderHook(() => useMentionables('c1', undefined), { wrapper })
    expect(listFeedThreads).not.toHaveBeenCalled()
    expect(listFeedPosts).not.toHaveBeenCalled()
    expect(listMentionables).not.toHaveBeenCalled()
  })

  it('useMentionables: a lista do @', async () => {
    vi.mocked(listMentionables).mockResolvedValue([capriMentionable])
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useMentionables('c1', 'p1'), {
      wrapper,
    })
    await waitFor(() => expect(result.current.data).toEqual([capriMentionable]))
    expect(listMentionables).toHaveBeenCalledWith('c1', 'p1')
  })

  it('usePostToFeed: o post entra na thread na hora, em ordem, sem mexer no cursor; posts e threads são pedidos de novo', async () => {
    const mine = feedPost({
      id: 'mine',
      author: { kind: 'person', userId: 'u1', name: 'Claudio' },
      createdAt: '2026-12-01T10:00:00.000Z',
    })
    vi.mocked(postToFeed).mockResolvedValue({ post: mine, mentioned: [] })
    const { wrapper, queryClient } = createHookWrapper()
    const key = feedPostsQueryKey('c1', 'p1', 'th1')
    const cursor = { after: feedPost().createdAt, afterId: 'po1' }
    queryClient.setQueryData<FeedPostsData>(key, {
      posts: [feedPost()],
      cursor,
      responding: [],
    })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => usePostToFeed('c1', 'p1', 'th1'), {
      wrapper,
    })
    await act(() => result.current.mutateAsync('oi'))
    expect(postToFeed).toHaveBeenCalledWith('c1', 'p1', 'th1', 'oi')
    const data = queryClient.getQueryData<FeedPostsData>(key)
    expect(data?.posts.map((p) => p.id)).toEqual(['po1', 'mine'])
    expect(data?.cursor).toEqual(cursor)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: key })
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: feedThreadsQueryKey('c1', 'p1'),
    })
  })

  it('o post enviado não faz a próxima leitura pular o que veio antes dele', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const first = feedPost({ id: 'a', createdAt: '2026-12-01T10:00:00.000Z' })
    const other = feedPost({ id: 'b', createdAt: '2026-12-01T10:01:00.000Z' })
    const mine = feedPost({ id: 'c', createdAt: '2026-12-01T10:02:00.000Z' })
    vi.mocked(listFeedPosts)
      .mockResolvedValueOnce(page([first]))
      .mockResolvedValueOnce(page([other, mine]))
      .mockResolvedValue(page([]))
    vi.mocked(postToFeed).mockResolvedValue({ post: mine, mentioned: [] })
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(
      () => ({
        posts: useFeedPosts('c1', 'p1', 'th1'),
        send: usePostToFeed('c1', 'p1', 'th1'),
      }),
      { wrapper },
    )
    await waitFor(() => expect(result.current.posts.data).toEqual([first]))
    await act(() => result.current.send.mutateAsync('oi'))
    await waitFor(() =>
      expect(result.current.posts.data).toEqual([first, other, mine]),
    )
    expect(listFeedPosts).toHaveBeenNthCalledWith(2, 'c1', 'p1', 'th1', {
      after: first.createdAt,
      afterId: 'a',
    })
    await vi.advanceTimersByTimeAsync(FEED_REFETCH_MS)
    await waitFor(() => expect(listFeedPosts).toHaveBeenCalledTimes(3))
    // leitura vazia: o cursor fica onde estava
    await vi.advanceTimersByTimeAsync(FEED_REFETCH_MS)
    await waitFor(() => expect(listFeedPosts).toHaveBeenCalledTimes(4))
    expect(listFeedPosts).toHaveBeenLastCalledWith('c1', 'p1', 'th1', {
      after: mine.createdAt,
      afterId: 'c',
    })
  })

  it('usePostToFeed: sem posts carregados, a lista começa pelo novo', async () => {
    vi.mocked(postToFeed).mockResolvedValue({ post: feedPost(), mentioned: [] })
    const { wrapper, queryClient } = createHookWrapper()
    const { result } = renderHook(() => usePostToFeed('c1', 'p1', 'th1'), {
      wrapper,
    })
    await act(() => result.current.mutateAsync('oi'))
    expect(
      queryClient.getQueryData(feedPostsQueryKey('c1', 'p1', 'th1')),
    ).toEqual({ posts: [feedPost()], cursor: null, responding: [] })
  })

  it('useFeedResponding: quem responde segue na tela até o post chegar ou 10 s depois de sair', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const reply = feedPost({
      id: 'reply',
      author: { kind: 'agent', agent: vex },
    })
    vi.mocked(listFeedPosts)
      .mockResolvedValueOnce(page([], [vexWorking]))
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(page([], [vexWorking]))
      .mockResolvedValue(page([reply]))
    const { wrapper } = createHookWrapper()
    const { result } = renderHook(() => useFeedResponding('c1', 'p1', 'th1'), {
      wrapper,
    })
    const names = () => result.current.data?.map((item) => item.agentName)
    await waitFor(() => expect(names()).toEqual(['Vex']))
    // saiu da lista: segue na tela por 10 s
    await vi.advanceTimersByTimeAsync(FEED_REFETCH_MS)
    await waitFor(() => expect(listFeedPosts).toHaveBeenCalledTimes(2))
    expect(names()).toEqual(['Vex'])
    await vi.advanceTimersByTimeAsync(FEED_REFETCH_MS)
    await waitFor(() => expect(listFeedPosts).toHaveBeenCalledTimes(3))
    expect(names()).toEqual(['Vex'])
    await vi.advanceTimersByTimeAsync(FEED_REFETCH_MS)
    await waitFor(() => expect(names()).toEqual([]))
    // de volta e, depois, o post dele chega
    await vi.advanceTimersByTimeAsync(FEED_REFETCH_MS)
    await waitFor(() => expect(names()).toEqual(['Vex']))
    await vi.advanceTimersByTimeAsync(FEED_REFETCH_MS)
    await waitFor(() => expect(names()).toEqual([]))
  })

  it('usePostToFeed guarda quem está respondendo', async () => {
    vi.mocked(postToFeed).mockResolvedValue({ post: feedPost(), mentioned: [] })
    const { wrapper, queryClient } = createHookWrapper()
    const key = feedPostsQueryKey('c1', 'p1', 'th1')
    const responding = [{ ...vexWorking, leftAt: null }]
    queryClient.setQueryData<FeedPostsData>(key, {
      posts: [],
      cursor: null,
      responding,
    })
    const { result } = renderHook(() => usePostToFeed('c1', 'p1', 'th1'), {
      wrapper,
    })
    await act(() => result.current.mutateAsync('oi'))
    expect(queryClient.getQueryData<FeedPostsData>(key)?.responding).toEqual(
      responding,
    )
  })
})
