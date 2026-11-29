import type {
  PlanRecord,
  PostRecord,
  TaskRecord,
  ThreadRecord,
} from '@capricorn/database'

import { seedAgent } from './hiring-world.js'
import type { InMemoryAgentRepositories } from './in-memory-agent-repositories.js'
import {
  PLAN_NOW,
  seedPlan,
  seedPlanWorld,
  setTask,
  topTask,
} from './plan-world.js'

export interface FeedWorld {
  plan: PlanRecord
  /** Tarefa 1 "Busca em português" (Squad Core), liderada pelo Vex. */
  search: TaskRecord
  /** Tarefa 2 "Guias" (Lançamentos), da Iara com o Kim, já pronta. */
  guides: TaskRecord
  /** Tarefa 3 "Verificar os critérios", com a Bia de revisora. */
  verify: TaskRecord
  general: ThreadRecord
  searchThread: ThreadRecord
}

/**
 * O feed do projeto `p1` (sobre `seedPlanWorld`): o Vex no Squad Core, um plano rodando com
 * "Busca em português" (líder Vex), "Guias" (Iara e Kim, pronta) e o Verificar (Bia), a Geral e a
 * thread da tarefa 1. Mencionáveis: Capri, Vex, Iara, Kim e Bia (a Vera e o Rui não têm tarefa).
 */
export async function seedFeedWorld(
  repos: InMemoryAgentRepositories,
): Promise<FeedWorld> {
  await seedPlanWorld(repos)
  seedAgent(repos, {
    id: 'vex',
    name: 'Vex',
    rank: 'specialist',
    roleId: 'technology.software-architect',
    sector: 'technology',
    squadId: 'core',
    iconFace: 7,
    iconScheme: 'b',
    hiredAt: new Date('2026-11-09T00:00:00Z'),
  })
  const plan = await seedPlan(repos, {
    tasks: [
      { title: 'Busca em português', squadId: 'core' },
      { title: 'Guias', squadId: 'launches' },
    ],
  })
  const search = topTask(repos, plan.id, 1)
  const guides = topTask(repos, plan.id, 2)
  const verify = topTask(repos, plan.id, 3)
  setTask(repos, search.id, { status: 'distributing', leaderId: 'vex' })
  setTask(repos, guides.id, {
    status: 'done',
    leaderId: 'iara',
    assigneeId: 'kim',
  })
  setTask(repos, verify.id, { verifierId: 'bia' })
  const general = await repos.feed.findOrCreateGeneral('acme', 'p1')
  const searchThread = await repos.feed.createTaskThread(
    'acme',
    'p1',
    search.id,
  )
  return {
    plan,
    search: repos.data.tasks.get(search.id)!,
    guides: repos.data.tasks.get(guides.id)!,
    verify: repos.data.tasks.get(verify.id)!,
    general,
    searchThread,
  }
}

/** Um post na thread, `minute` minutos depois de `PLAN_NOW` (o padrão é uma mensagem do Vex). */
export async function seedPost(
  repos: InMemoryAgentRepositories,
  threadId: string,
  minute: number,
  fields: Partial<Omit<PostRecord, 'id' | 'threadId' | 'createdAt'>> = {},
): Promise<PostRecord> {
  return (await repos.feed.createPost({
    threadId,
    type: 'message',
    authorKind: 'agent',
    authorAgentId: 'vex',
    text: `post ${minute}`,
    createdAt: new Date(PLAN_NOW.getTime() + minute * 60_000),
    ...fields,
  }))!
}
