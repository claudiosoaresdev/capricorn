'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { FeedPost } from '@/lib/api/types'
import {
  type FeedCursor,
  listFeedPosts,
  listFeedThreads,
  listMentionables,
  postToFeed,
} from '@/services/feed.service'

/** O feed se atualiza por consulta (sem SSE). */
export const FEED_REFETCH_MS = 5_000

const feedKey = (companyId: string, projectId: string) =>
  ['companies', companyId, 'projects', projectId, 'feed'] as const

export const feedThreadsQueryKey = (companyId: string, projectId: string) =>
  [...feedKey(companyId, projectId), 'threads'] as const

/**
 * Posts fora do prefixo das threads: invalidar as threads não pode cancelar
 * (e desfazer) a leitura dos posts em andamento.
 */
export const feedPostsQueryKey = (
  companyId: string,
  projectId: string,
  threadId: string,
) => [...feedKey(companyId, projectId), 'posts', threadId] as const

/**
 * O que a thread guarda: os posts e onde a última leitura da API parou. O
 * post enviado entra na lista sem mexer no cursor, para a próxima leitura não
 * pular o que outros postaram antes dele.
 */
export type FeedPostsData = { posts: FeedPost[]; cursor: FeedCursor | null }

const byDateAndId = (a: FeedPost, b: FeedPost) =>
  a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)

/** Junta os posts novos aos que já estavam, sem repetir (pelo id), em ordem. */
function mergePosts(current: FeedPost[], incoming: FeedPost[]): FeedPost[] {
  const known = new Set(current.map((post) => post.id))
  return [...current, ...incoming.filter((post) => !known.has(post.id))].sort(
    byDateAndId,
  )
}

/** `GET …/feed/threads`, a cada 5 s. */
export function useFeedThreads(
  companyId: string | undefined,
  projectId: string | undefined,
) {
  return useQuery({
    queryKey: feedThreadsQueryKey(companyId ?? '', projectId ?? ''),
    queryFn: () => listFeedThreads(companyId as string, projectId as string),
    enabled: Boolean(companyId && projectId),
    refetchInterval: FEED_REFETCH_MS,
  })
}

/**
 * Posts de uma thread: a primeira leitura traz os 50 mais novos; a cada 5 s,
 * só os que vieram depois do último lido (cursor `after` + `afterId`), somados
 * aos que já estavam, em ordem de data.
 */
export function useFeedPosts(
  companyId: string | undefined,
  projectId: string | undefined,
  threadId: string | undefined,
) {
  const queryClient = useQueryClient()
  const queryKey = feedPostsQueryKey(
    companyId ?? '',
    projectId ?? '',
    threadId ?? '',
  )
  return useQuery({
    queryKey,
    queryFn: async (): Promise<FeedPostsData> => {
      const cursor = queryClient.getQueryData<FeedPostsData>(queryKey)?.cursor
      const incoming = await listFeedPosts(
        companyId as string,
        projectId as string,
        threadId as string,
        cursor ?? undefined,
      )
      const last = incoming.at(-1)
      // relê o cache: um post enviado pode ter entrado durante a consulta
      const current = queryClient.getQueryData<FeedPostsData>(queryKey)
      return {
        posts: mergePosts(current?.posts ?? [], incoming),
        cursor: last
          ? { after: last.createdAt, afterId: last.id }
          : (current?.cursor ?? null),
      }
    },
    select: (data) => data.posts,
    enabled: Boolean(companyId && projectId && threadId),
    refetchInterval: FEED_REFETCH_MS,
  })
}

/** A lista do @ (a Capri e os agentes com tarefa no projeto). */
export function useMentionables(
  companyId: string | undefined,
  projectId: string | undefined,
) {
  return useQuery({
    queryKey: [...feedKey(companyId ?? '', projectId ?? ''), 'mentionables'],
    queryFn: () => listMentionables(companyId as string, projectId as string),
    enabled: Boolean(companyId && projectId),
    staleTime: FEED_REFETCH_MS,
  })
}

/**
 * Posta na thread: o post entra na lista na hora e as threads (contagem e
 * último post) são pedidas de novo. O erro fica com quem chama.
 */
export function usePostToFeed(
  companyId: string,
  projectId: string,
  threadId: string,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (text: string) =>
      postToFeed(companyId, projectId, threadId, text),
    onSuccess: ({ post }) => {
      const postsKey = feedPostsQueryKey(companyId, projectId, threadId)
      queryClient.setQueryData<FeedPostsData>(postsKey, (current) => ({
        posts: mergePosts(current?.posts ?? [], [post]),
        cursor: current?.cursor ?? null,
      }))
      void queryClient.invalidateQueries({ queryKey: postsKey })
      void queryClient.invalidateQueries({
        queryKey: feedThreadsQueryKey(companyId, projectId),
      })
    },
  })
}
