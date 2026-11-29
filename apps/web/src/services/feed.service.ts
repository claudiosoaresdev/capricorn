import { api } from '@/lib/api/client'
import type {
  FeedMentionable,
  FeedPost,
  FeedPostResult,
  FeedResponding,
  FeedThread,
} from '@/lib/api/types'

/** Feed do projeto: `/companies/:companyId/projects/:projectId/feed`. */

const feedPath = (companyId: string, projectId: string, path: string) =>
  `/companies/${encodeURIComponent(companyId)}/projects/${encodeURIComponent(projectId)}/feed${path}`

const postsPath = (companyId: string, projectId: string, threadId: string) =>
  feedPath(
    companyId,
    projectId,
    `/threads/${encodeURIComponent(threadId)}/posts`,
  )

/** Onde a última leitura parou: o `createdAt` e o `id` do último post. */
export type FeedCursor = { after: string; afterId: string }

/** As threads: a Geral primeiro, depois as de tarefa pela última atividade. */
export async function listFeedThreads(
  companyId: string,
  projectId: string,
): Promise<FeedThread[]> {
  const { data } = await api.get<{ threads: FeedThread[] }>(
    feedPath(companyId, projectId, '/threads'),
  )
  return data.threads
}

/** Uma leitura da thread: os posts e quem uma pessoa chamou e ainda não respondeu. */
export type FeedPostsPage = { posts: FeedPost[]; responding: FeedResponding[] }

/**
 * Até 50 posts, do mais antigo ao mais novo: sem cursor, os mais novos; com
 * ele, os que vieram depois (mesmo milissegundo desempata pelo id). Quem está
 * respondendo vem inteiro em toda leitura.
 */
export async function listFeedPosts(
  companyId: string,
  projectId: string,
  threadId: string,
  cursor?: FeedCursor,
): Promise<FeedPostsPage> {
  const { data } = await api.get<FeedPostsPage>(
    postsPath(companyId, projectId, threadId),
    { params: cursor ? { ...cursor } : {} },
  )
  return { posts: data.posts, responding: data.responding }
}

/** Posta na thread; cada `@Nome` da lista do @ vira mensagem para o agente. */
export async function postToFeed(
  companyId: string,
  projectId: string,
  threadId: string,
  text: string,
): Promise<FeedPostResult> {
  return (
    await api.post<FeedPostResult>(postsPath(companyId, projectId, threadId), {
      text,
    })
  ).data
}

/** A lista do @: a Capri e os agentes com tarefa no projeto. */
export async function listMentionables(
  companyId: string,
  projectId: string,
): Promise<FeedMentionable[]> {
  const { data } = await api.get<{ agents: FeedMentionable[] }>(
    feedPath(companyId, projectId, '/mentionables'),
  )
  return data.agents
}
