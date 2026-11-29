import type { FeedPostType } from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import type {
  AgentRoleRepository,
  FeedRepository,
  PostRecord,
  ProjectRepository,
  TeamRepository,
  ThreadRecord,
} from '@capricorn/database'

import { ROLE_FALLBACK_TITLE } from '../services/agent-brief.js'
import { SYSTEM_AUTHOR } from '../services/task-dispatch.js'
import type { PersonNames } from './agent-detail.js'
import {
  type AgentMini,
  openProjectPlans,
  type PlansInput,
} from './plan-view.js'
import { type AgentCard, loadRoleLookup, toAgentCard } from './team-view.js'

export const THREAD_NOT_FOUND_MESSAGE = 'Thread não encontrada.'
/** Quem escreveu e não é mais achado (a conta sumiu). */
export const PERSON_FALLBACK_NAME = 'Pessoa'

/** As rotas do feed: `/companies/:companyId/projects/:projectId/feed`. */
export type FeedInput = PlansInput

export interface ThreadInput extends FeedInput {
  readonly threadId: string
}

/**
 * Quem escreveu o post. Agente que saiu da empresa: `agent: null`. Pessoa: o `userId` (para a
 * web mostrar "Você" nos posts de quem lê; `null` se o post não guardou) e o nome.
 */
export type PostAuthor =
  | { kind: 'agent'; agent: AgentMini | null }
  | { kind: 'person'; userId: string | null; name: string }
  | { kind: 'system' }

export interface PostView {
  id: string
  type: FeedPostType
  author: PostAuthor
  text: string
  /** O squad do pedido de ajuda (`help_request`); `null` nos outros ou se o squad sumiu. */
  targetSquad: { id: string; name: string } | null
  /** O pedido do Sua vez de um post `approval`. */
  approvalId: string | null
  createdAt: string
}

export interface FeedViewDeps {
  readonly projects: Pick<ProjectRepository, 'findManyByIds'>
  readonly teams: Pick<TeamRepository, 'listTree' | 'findCapri'>
  readonly agentRoles: Pick<AgentRoleRepository, 'listByCompany'>
  readonly feed: Pick<FeedRepository, 'findThread'>
  readonly users: PersonNames
}

/**
 * A thread da URL, se a pessoa lê o projeto (senão 404 do projeto) e a thread é dele (de outro
 * projeto ou inexistente: 404 da thread).
 */
export async function openThread(
  deps: Pick<FeedViewDeps, 'projects' | 'feed'>,
  input: ThreadInput,
): Promise<ThreadRecord> {
  await openProjectPlans(deps, input)
  const thread = await deps.feed.findThread(input.threadId)
  if (thread?.projectId !== input.projectId) {
    throw new AuthError('not_found', THREAD_NOT_FOUND_MESSAGE)
  }
  return thread
}

/**
 * Quem escreve no feed da empresa: os agentes (com rosto) e os squads, lidos uma vez; as pessoas,
 * buscadas uma vez cada por pedido.
 */
export interface FeedAuthors {
  agent(agentId: string | null): AgentMini | null
  squadName(squadId: string): string | undefined
  /** O nome de quem escreveu, como a lista de threads e o pedido de resposta mostram. */
  nameOf(post: PostRecord): Promise<string>
  author(post: PostRecord): Promise<PostAuthor>
}

export async function loadFeedAuthors(
  deps: FeedViewDeps,
  companyId: string,
): Promise<FeedAuthors> {
  const [tree, capri, roleOf] = await Promise.all([
    deps.teams.listTree(companyId),
    deps.teams.findCapri(companyId),
    loadRoleLookup(deps.agentRoles, companyId),
  ])
  const squads = tree.flatMap((team) => team.squads)
  const agents = new Map<string, AgentCard>(
    [...squads.flatMap((s) => s.agents), ...(capri ? [capri] : [])].map(
      (agent) => [agent.id, toAgentCard(agent, roleOf)],
    ),
  )
  const squadNames = new Map(squads.map((s) => [s.id, s.name]))
  // uma busca por pessoa neste pedido, por mais posts que ela tenha
  const people = new Map<string, Promise<string>>()
  const personName = (userId: string | null): Promise<string> => {
    if (userId === null) return Promise.resolve(PERSON_FALLBACK_NAME)
    let name = people.get(userId)
    if (!name) {
      name = deps.users
        .findById(userId)
        .then((person) => person?.name ?? PERSON_FALLBACK_NAME)
      people.set(userId, name)
    }
    return name
  }
  const agent = (agentId: string | null): AgentMini | null => {
    const card = agentId === null ? undefined : agents.get(agentId)
    if (!card) return null
    const { id, name, rank, iconFace, iconScheme } = card
    return { id, name, rank, iconFace, iconScheme }
  }
  return {
    agent,
    squadName: (squadId) => squadNames.get(squadId),
    async nameOf(post) {
      if (post.authorKind === 'agent') {
        return agent(post.authorAgentId)?.name ?? ROLE_FALLBACK_TITLE
      }
      if (post.authorKind === 'person') return personName(post.authorUserId)
      return SYSTEM_AUTHOR
    },
    async author(post) {
      if (post.authorKind === 'agent') {
        return { kind: 'agent', agent: agent(post.authorAgentId) }
      }
      if (post.authorKind === 'person') {
        return {
          kind: 'person',
          userId: post.authorUserId,
          name: await personName(post.authorUserId),
        }
      }
      return { kind: 'system' }
    },
  }
}

/** Os posts como o feed lê, na ordem recebida. */
export async function presentPosts(
  authors: FeedAuthors,
  posts: readonly PostRecord[],
): Promise<PostView[]> {
  const views: PostView[] = []
  for (const post of posts) {
    const squadName =
      post.targetSquadId === null
        ? undefined
        : authors.squadName(post.targetSquadId)
    views.push({
      id: post.id,
      type: post.type,
      author: await authors.author(post),
      text: post.text,
      targetSquad:
        squadName === undefined
          ? null
          : { id: post.targetSquadId!, name: squadName },
      approvalId: post.approvalId,
      createdAt: post.createdAt.toISOString(),
    })
  }
  return views
}
