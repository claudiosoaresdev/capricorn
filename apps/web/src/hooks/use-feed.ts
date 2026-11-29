'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { FeedPost, FeedResponding } from '@/lib/api/types'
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
 * Quanto tempo quem saiu de `responding` segue na tela sem o post dele: a API
 * posta a resposta até ~5 s depois de a execução terminar.
 */
export const RESPONDING_GRACE_MS = 10_000

/** Quem está respondendo na tela; `leftAt`: quando saiu da lista da API. */
export type KeptResponding = FeedResponding & { leftAt: number | null }

/**
 * O que a thread guarda: os posts, onde a última leitura da API parou e quem
 * está respondendo. O post enviado entra na lista sem mexer no cursor, para a
 * próxima leitura não pular o que outros postaram antes dele.
 */
export type FeedPostsData = {
  posts: FeedPost[]
  cursor: FeedCursor | null
  responding: KeptResponding[]
}

/**
 * A linha que a API posta quando a resposta não sai (texto fixo dela; o post
 * não traz a execução, então o nome identifica o agente).
 */
const failedText = (agent: string) => `${agent} não conseguiu responder.`

/**
 * Quem está respondendo depois de uma leitura: os da API, na ordem dela, e
 * quem saiu dela até o post dele (ou "{agente} não conseguiu responder.")
 * chegar nos posts novos ou passar o prazo,
 * para a tela não ficar vazia entre o fim da execução e a resposta.
 */
export function keepResponding(
  previous: KeptResponding[],
  current: FeedResponding[],
  incoming: FeedPost[],
  now: number,
): KeptResponding[] {
  const present = new Set(current.map((item) => item.agentId))
  const posted = new Set(
    incoming.flatMap((post) =>
      post.author.kind === 'agent' && post.author.agent
        ? [post.author.agent.id]
        : [],
    ),
  )
  // o varredor não conseguiu a resposta: a linha do sistema, pelo nome
  const failed = new Set(
    incoming.flatMap((post) => (post.type === 'system' ? [post.text] : [])),
  )
  const left = previous
    .filter(
      (item) =>
        !present.has(item.agentId) &&
        !posted.has(item.agentId) &&
        !failed.has(failedText(item.agentName)),
    )
    .map((item) => ({ ...item, leftAt: item.leftAt ?? now }))
    .filter((item) => now - item.leftAt < RESPONDING_GRACE_MS)
  return [...current.map((item) => ({ ...item, leftAt: null })), ...left]
}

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

/** A leitura da thread (a mesma para os posts e para quem responde). */
function useFeedPostsQuery<T>(
  companyId: string | undefined,
  projectId: string | undefined,
  threadId: string | undefined,
  select: (data: FeedPostsData) => T,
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
      const page = await listFeedPosts(
        companyId as string,
        projectId as string,
        threadId as string,
        cursor ?? undefined,
      )
      const incoming = page.posts
      const last = incoming.at(-1)
      // relê o cache: um post enviado pode ter entrado durante a consulta
      const current = queryClient.getQueryData<FeedPostsData>(queryKey)
      return {
        posts: mergePosts(current?.posts ?? [], incoming),
        cursor: last
          ? { after: last.createdAt, afterId: last.id }
          : (current?.cursor ?? null),
        responding: keepResponding(
          current?.responding ?? [],
          page.responding,
          incoming,
          Date.now(),
        ),
      }
    },
    select,
    enabled: Boolean(companyId && projectId && threadId),
    refetchInterval: FEED_REFETCH_MS,
  })
}

const selectPosts = (data: FeedPostsData) => data.posts
const selectResponding = (data: FeedPostsData) => data.responding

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
  return useFeedPostsQuery(companyId, projectId, threadId, selectPosts)
}

/**
 * Quem está respondendo na thread (Paper "Agente respondendo" e "Resposta na
 * fila"): a lista da API a cada 5 s, mais quem acabou de sair dela até o post
 * dele chegar ou passarem 10 s.
 */
export function useFeedResponding(
  companyId: string | undefined,
  projectId: string | undefined,
  threadId: string | undefined,
) {
  return useFeedPostsQuery(companyId, projectId, threadId, selectResponding)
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
        responding: current?.responding ?? [],
      }))
      void queryClient.invalidateQueries({ queryKey: postsKey })
      void queryClient.invalidateQueries({
        queryKey: feedThreadsQueryKey(companyId, projectId),
      })
    },
  })
}
