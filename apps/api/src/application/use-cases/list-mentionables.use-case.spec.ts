import { beforeEach, describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'

import { type FeedWorld, seedFeedWorld } from '../../testing/feed-world.js'
import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import {
  planDeps,
  seedPlan,
  seedTaskRun,
  setTask,
  topTask,
} from '../../testing/plan-world.js'
import { ListMentionables } from './list-mentionables.use-case.js'

let repos: InMemoryAgentRepositories
let world: FeedWorld
let useCase: ListMentionables

const input = (
  overrides: Partial<Parameters<ListMentionables['execute']>[0]> = {},
) => ({
  ability: abilityOf('owner'),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  ...overrides,
})

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  world = await seedFeedWorld(repos)
  useCase = new ListMentionables(
    planDeps(repos, { audit: new RecordingAuditLog() }),
  )
})

describe('ListMentionables', () => {
  it('the Capri first, then the agents with a task in the project (leader, assignee or reviewer) by name', async () => {
    seedTaskRun(repos, world.search, {
      id: 'run-vex',
      agentId: 'vex',
      role: 'distribute',
      status: 'running',
    })

    const { agents } = await useCase.execute(input())

    expect(agents).toStrictEqual([
      { agentId: 'capri', name: 'Capri', squadName: null, status: 'idle' },
      // revisora de um Verificar que ainda não começou
      {
        agentId: 'bia',
        name: 'Bia',
        squadName: 'Lançamentos',
        status: 'waiting',
      },
      // tarefa pronta: nada a fazer
      {
        agentId: 'iara',
        name: 'Iara',
        squadName: 'Lançamentos',
        status: 'idle',
      },
      { agentId: 'kim', name: 'Kim', squadName: 'Lançamentos', status: 'idle' },
      // com uma execução agora
      { agentId: 'vex', name: 'Vex', squadName: 'Core', status: 'working' },
    ])
  })

  it('an open task of a finished plan does not make anyone wait', async () => {
    await repos.plans.transitionPlan(world.plan.id, ['running'], {
      status: 'cancelled',
    })

    const { agents } = await useCase.execute(input())

    expect(agents.map((a) => a.status)).toEqual([
      'idle',
      'idle',
      'idle',
      'idle',
      'idle',
    ])
  })

  it('only the Capri when no plan has given anyone a task; agents of another project or gone stay out', async () => {
    const other = await seedPlan(repos, {
      projectId: 'p2',
      chatId: 'chat-p2',
      slug: 'outro',
    })
    setTask(repos, topTask(repos, other.id, 1).id, { leaderId: 'vera' })
    for (const task of [world.search, world.guides, world.verify]) {
      setTask(repos, task.id, {
        leaderId: null,
        assigneeId: null,
        verifierId: null,
      })
    }
    // quem saiu da empresa (o id ficou na tarefa) não aparece
    setTask(repos, world.search.id, { assigneeId: 'sumiu' })
    // a Capri trabalhando no chat
    repos.data.runs.set('run-capri', {
      id: 'run-capri',
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'capri',
      chatId: 'chat-capri',
      taskId: null,
      threadId: null,
      taskRole: null,
      squadId: null,
      status: 'queued',
      error: null,
      sessionId: null,
      resultText: null,
      costUsd: 0,
      inputTokens: 0,
      outputTokens: 0,
      createdAt: new Date(0),
      finishedAt: null,
    })

    const { agents } = await useCase.execute(input())

    expect(agents).toStrictEqual([
      { agentId: 'capri', name: 'Capri', squadName: null, status: 'working' },
    ])
  })

  it('a company without the Capri lists only the agents with tasks', async () => {
    repos.data.agents.delete('capri')

    const { agents } = await useCase.execute(input())

    expect(agents.map((a) => a.name)).toEqual(['Bia', 'Iara', 'Kim', 'Vex'])
  })

  it('member outside the project → 404', async () => {
    await expect(
      useCase.execute(input({ ability: abilityOf('member', ['p2']) })),
    ).rejects.toMatchObject(
      new AuthError('not_found', 'Projeto não encontrado.'),
    )
  })
})
