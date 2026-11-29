import type { FeedMentionable, FeedPost, FeedThread } from '@/lib/api/types'

import { at, nyx, vex } from './plan-fixtures'

/** A Geral do projeto (padrão: sem posts). */
export const generalThread = (over: Partial<FeedThread> = {}): FeedThread => ({
  id: 'th-geral',
  kind: 'general',
  task: null,
  postCount: 0,
  lastPost: null,
  ...over,
})

/** A thread da tarefa 2 do Paper ("Busca em português", Trabalhando). */
export const taskThread = (over: Partial<FeedThread> = {}): FeedThread => ({
  id: 'th-2',
  kind: 'task',
  task: {
    n: 2,
    title: 'Busca em português',
    status: 'working',
    planTitle: 'Central de ajuda',
  },
  postCount: 11,
  lastPost: { by: 'Nyx', text: 'Juno ajuda por 30 min', at: at(18, 27) },
  ...over,
})

/** Um post (padrão: mensagem do Vex às 18h24). */
export const feedPost = (over: Partial<FeedPost> = {}): FeedPost => ({
  id: 'po1',
  type: 'message',
  author: { kind: 'agent', agent: vex },
  text: 'Vou trocar o índice para stemmer pt-BR.',
  targetSquad: null,
  approvalId: null,
  createdAt: at(18, 24),
  ...over,
})

/** Os posts da thread de tarefa do Paper (Q6W), um de cada tipo. */
export const paperPosts = (): FeedPost[] => [
  feedPost({
    id: 'p-system',
    type: 'system',
    author: { kind: 'system' },
    text: 'Capri criou a tarefa no plano · aceite: "instalar" acha "instalação"',
    createdAt: at(18, 22),
  }),
  feedPost({
    id: 'p-handoff',
    type: 'handoff',
    text: 'Capri passou a tarefa para Vex, líder do Squad Busca',
    createdAt: at(18, 22),
  }),
  feedPost({ id: 'p-message' }),
  feedPost({
    id: 'p-help',
    type: 'help_request',
    text: '@Nyx, alguém do Docs monta a lista de sinônimos?',
    targetSquad: { id: 's-docs', name: 'Squad Docs' },
    createdAt: at(18, 26),
  }),
  feedPost({
    id: 'p-decision',
    type: 'decision',
    author: { kind: 'agent', agent: nyx },
    text: 'Juno ajuda por 30 min. @Juno, a lista vai em search/sinonimos.json.',
    createdAt: at(18, 27),
  }),
  feedPost({
    id: 'p-report',
    type: 'report',
    author: { kind: 'agent', agent: nyx },
    text: 'Lista pronta.',
    createdAt: at(18, 28),
  }),
  feedPost({
    id: 'p-approval',
    type: 'approval',
    text: 'Vex pediu para rodar pnpm add @orama/stemmers',
    approvalId: 'ap1',
    createdAt: at(18, 29),
  }),
]

export const mentionable = (
  over: Partial<FeedMentionable> = {},
): FeedMentionable => ({
  agentId: 'mika',
  name: 'Mika',
  squadName: 'Squad Interface',
  status: 'waiting',
  ...over,
})

export const capriMentionable = mentionable({
  agentId: 'capri',
  name: 'Capri',
  squadName: null,
  status: 'idle',
})
