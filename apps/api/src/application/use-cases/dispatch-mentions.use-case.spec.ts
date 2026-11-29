import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { TaskAssignCommand } from '@capricorn/agents'
import { RecordingAuditLog } from '@capricorn/auth/testing'

import {
  type FeedWorld,
  seedFeedWorld,
  seedPost,
} from '../../testing/feed-world.js'
import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import {
  PLAN_NOW,
  planDeps,
  planHub,
  seedTaskRun,
} from '../../testing/plan-world.js'
import { seedSpend } from '../../testing/spending-world.js'
import { AgentGoneError } from '../services/task-dispatch.js'
import { DispatchMentions } from './dispatch-mentions.use-case.js'

let repos: InMemoryAgentRepositories
let world: FeedWorld
let deps: ReturnType<typeof planDeps>
let useCase: DispatchMentions

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  world = await seedFeedWorld(repos)
  deps = planDeps(repos, { audit: new RecordingAuditLog(), hub: planHub() })
  useCase = new DispatchMentions(deps)
})

/** A pessoa (Ana) posta na thread mencionando o agente (como o `PostToFeed` grava). */
async function mention(
  threadId: string,
  agentId: string,
  minute: number,
  text = `@${agentId}, olha isso`,
) {
  const post = await seedPost(repos, threadId, minute, {
    authorKind: 'person',
    authorAgentId: null,
    authorUserId: 'user-ana',
    text,
  })
  await repos.feed.createMentions([
    { postId: post.id, threadId, projectId: 'p1', agentId },
  ])
  return post
}

const replies = () =>
  deps.hub.sent.map((s) => (s.command as TaskAssignCommand).payload)

/** A execução de resposta do agente terminou com o texto dado. */
function finishReply(runId: string, text: string | null) {
  Object.assign(repos.data.runs.get(runId)!, {
    status: 'completed',
    resultText: text,
  })
}

describe('DispatchMentions', () => {
  it('Geral: a reply run without workspace, with the last posts of the thread in the prompt', async () => {
    await seedPost(repos, world.general.id, 1, { text: 'Busca pronta.' })
    await mention(world.general.id, 'capri', 2, '@Capri, resume o que rolou?')

    await useCase.execute()

    const [reply] = replies()
    expect(reply).toMatchObject({
      type: 'task.assign',
      projectId: 'p1',
      agentId: 'capri',
      planId: null,
      taskId: null,
      threadId: world.general.id,
      role: 'reply',
      workspace: null,
      resumeSessionId: null,
      squadMembers: [],
    })
    expect(reply!.prompt).toContain('Vex: Busca pronta.')
    expect(reply!.prompt).toContain('Ana: @Capri, resume o que rolou?')
    expect(repos.data.runs.get(reply!.runId)).toMatchObject({
      chatId: null,
      taskId: null,
      threadId: world.general.id,
      taskRole: 'reply',
      status: 'queued',
    })
    expect(repos.data.feedMentions[0]!.deliveredRunId).toBe(reply!.runId)
  })

  it('task thread: the plan workspace and the task in the prompt, and the task is not taken', async () => {
    await mention(world.searchThread.id, 'vex', 1)

    await useCase.execute()

    const [reply] = replies()
    expect(reply).toMatchObject({
      agentId: 'vex',
      planId: world.plan.id,
      taskId: world.search.id,
      threadId: world.searchThread.id,
      role: 'reply',
      workspace: {
        slug: 'central-de-ajuda',
        branch: 'capricorn/plan-central-de-ajuda',
        commitMessage: expect.stringMatching(
          /^Central de ajuda: tarefa \d+ · /,
        ),
      },
    })
    expect(reply!.prompt).toContain('Busca em português')
    expect(repos.data.tasks.get(world.search.id)!.currentRunId).toBeNull()
  })

  it('busy agent gets the reply run only after the current run ends', async () => {
    seedTaskRun(repos, world.search, {
      id: 'run-vex',
      agentId: 'vex',
      role: 'distribute',
      status: 'running',
    })
    await mention(world.searchThread.id, 'vex', 1)

    await useCase.execute()

    expect(replies()).toEqual([])
    expect(repos.data.feedMentions[0]!.deliveredRunId).toBeNull()

    repos.data.runs.get('run-vex')!.status = 'completed'
    await useCase.execute()

    expect(replies()).toHaveLength(1)
    expect(replies()[0]!.agentId).toBe('vex')
    expect(repos.data.feedMentions[0]!.deliveredRunId).toBe(replies()[0]!.runId)
  })

  it('two mentions in the same thread → one reply run', async () => {
    await mention(world.searchThread.id, 'vex', 1)
    await mention(world.searchThread.id, 'vex', 2, '@Vex, e os sinônimos?')
    // na Geral também: o Vex já ganhou uma execução nesta rodada, então esta espera
    await mention(world.general.id, 'vex', 3)

    await useCase.execute()

    expect(replies()).toHaveLength(1)
    const runId = replies()[0]!.runId
    expect(replies()[0]!.prompt).toContain('Ana: @Vex, e os sinônimos?')
    expect(repos.data.feedMentions.map((m) => m.deliveredRunId)).toEqual([
      runId,
      runId,
      null,
    ])

    finishReply(runId, 'Feito.')
    await useCase.execute()

    expect(replies()).toHaveLength(2)
    expect(replies()[1]).toMatchObject({
      agentId: 'vex',
      threadId: world.general.id,
    })
  })

  it('help request target leader answers with a decision post', async () => {
    // o Vex pede ajuda ao Lançamentos: a menção vai para a Iara, líder de lá (Task 12)
    const help = await seedPost(repos, world.searchThread.id, 1, {
      type: 'help_request',
      targetSquadId: 'launches',
      text: 'Alguém do Lançamentos monta a lista de termos?',
    })
    await repos.feed.createMentions([
      {
        postId: help.id,
        threadId: world.searchThread.id,
        projectId: 'p1',
        agentId: 'iara',
      },
    ])

    await useCase.execute()
    const [reply] = replies()
    expect(reply).toMatchObject({ agentId: 'iara', role: 'reply' })

    finishReply(reply!.runId, 'Aceito. @Kim ajuda por 30 min.')
    await useCase.execute()

    expect(repos.data.feedPosts.at(-1)).toMatchObject({
      threadId: world.searchThread.id,
      type: 'decision',
      authorKind: 'agent',
      authorAgentId: 'iara',
      text: 'Aceito. @Kim ajuda por 30 min.',
      runId: reply!.runId,
      createdAt: PLAN_NOW,
    })
    // a decisão cita o Kim, mas post de agente não cria menção
    expect(repos.data.feedMentions).toHaveLength(1)
  })

  it('agent post with @ does not create a mention; the reply is posted once', async () => {
    await mention(world.searchThread.id, 'vex', 1)
    await useCase.execute()
    const runId = replies()[0]!.runId

    finishReply(runId, '@Iara, pode revisar a lista?')
    await useCase.execute()
    await useCase.execute()

    const posted = repos.data.feedPosts.filter((p) => p.runId === runId)
    expect(posted).toEqual([
      expect.objectContaining({
        type: 'message',
        authorAgentId: 'vex',
        text: '@Iara, pode revisar a lista?',
      }),
    ])
    expect(repos.data.feedMentions).toHaveLength(1)
    expect(replies()).toHaveLength(1)
  })

  it('a reply that failed, was cancelled or ended without text: a system line says so, once', async () => {
    await mention(world.searchThread.id, 'vex', 1)
    await mention(world.general.id, 'capri', 2)
    await mention(world.general.id, 'iara', 3)
    await mention(world.general.id, 'bia', 4)
    await useCase.execute()
    const [vex, capri, iara, bia] = replies()
    finishReply(vex!.runId, '   ')
    finishReply(bia!.runId, null)
    repos.data.runs.get(capri!.runId)!.status = 'failed'
    repos.data.runs.get(iara!.runId)!.status = 'cancelled'
    repos.data.agents.delete('iara')

    await useCase.execute()
    await useCase.execute()

    const lines = repos.data.feedPosts.filter((p) => p.type === 'system')
    expect(lines).toEqual([
      expect.objectContaining({
        threadId: world.searchThread.id,
        authorKind: 'system',
        authorAgentId: null,
        text: 'Vex não conseguiu responder.',
        runId: vex!.runId,
        eventId: `reply-failed:${vex!.runId}`,
        createdAt: PLAN_NOW,
      }),
      expect.objectContaining({
        threadId: world.general.id,
        text: 'Capri não conseguiu responder.',
      }),
      // quem saiu da empresa: o nome genérico
      expect.objectContaining({
        threadId: world.general.id,
        text: 'Agente não conseguiu responder.',
      }),
      expect.objectContaining({ text: 'Bia não conseguiu responder.' }),
    ])
    expect(
      repos.data.feedPosts.filter((p) => p.authorKind === 'agent'),
    ).toEqual([])
  })

  it('a reply run whose permission request posted with its runId still gets its answer posted', async () => {
    await mention(world.searchThread.id, 'vex', 1)
    await useCase.execute()
    const runId = replies()[0]!.runId
    // o pedido de permissão da execução foi para a thread com o runId (Task 12)
    await seedPost(repos, world.searchThread.id, 2, {
      type: 'approval',
      approvalId: 'a-perm',
      runId,
      text: 'Vex pediu para rodar pnpm test',
    })
    finishReply(runId, 'Rodei os testes: verdes.')

    await useCase.execute()

    expect(repos.data.feedPosts.at(-1)).toMatchObject({
      type: 'message',
      authorAgentId: 'vex',
      text: 'Rodei os testes: verdes.',
      eventId: `reply:${runId}`,
    })
  })

  it('the agent already answered with feed_post in the reply run: nothing more is posted', async () => {
    await mention(world.searchThread.id, 'vex', 1)
    await useCase.execute()
    const runId = replies()[0]!.runId
    await seedPost(repos, world.searchThread.id, 2, {
      runId,
      text: 'Já respondi aqui.',
    })
    finishReply(runId, 'Respondi na thread.')

    await useCase.execute()

    expect(
      repos.data.feedPosts.filter((p) => p.runId === runId).map((p) => p.text),
    ).toEqual(['Já respondi aqui.'])
  })

  it('runner offline: the reply waits queued for the runner, the mention is delivered', async () => {
    deps.hub.online = false
    await mention(world.searchThread.id, 'vex', 1)

    await useCase.execute()

    expect(deps.hub.sent).toEqual([])
    const [command] = [...repos.data.commands.values()]
    expect(command).toMatchObject({ runnerId: 'runner-1', type: 'task.assign' })
    expect(repos.data.feedMentions[0]!.deliveredRunId).toBe(
      (command!.payload as { runId: string }).runId,
    )
  })

  it('project without a computer: the mention waits, quietly', async () => {
    repos.data.projectRunners.delete('p1')
    await mention(world.searchThread.id, 'vex', 1)

    await expect(useCase.execute()).resolves.toBeUndefined()

    expect(repos.data.runs.size).toBe(0)
    expect(repos.data.feedMentions[0]!.deliveredRunId).toBeNull()
  })

  it('spending limit at 100%: the mention waits', async () => {
    await repos.spending.setLimit({
      companyId: 'acme',
      squadId: 'core',
      amountUsd: 1,
      userId: 'u1',
      now: PLAN_NOW,
    })
    seedSpend(repos, { usd: 1, squadId: 'core' })
    await mention(world.searchThread.id, 'vex', 1)

    await useCase.execute()

    expect(replies()).toEqual([])
    expect(repos.data.feedMentions[0]!.deliveredRunId).toBeNull()
  })

  it('an agent that is gone fails its group; the other groups still go', async () => {
    await mention(world.general.id, 'sumiu', 1)
    await mention(world.searchThread.id, 'vex', 2)

    await expect(useCase.execute()).rejects.toBeInstanceOf(AgentGoneError)

    expect(replies().map((r) => r.agentId)).toEqual(['vex'])
  })

  it('several failures in a round are thrown together', async () => {
    await mention(world.general.id, 'sumiu', 1)
    await mention(world.searchThread.id, 'vex', 2)
    vi.spyOn(repos.spending, 'listLimits').mockRejectedValueOnce(
      new Error('banco caiu'),
    )

    const error: unknown = await useCase.execute().catch((e: unknown) => e)

    expect(error).toBeInstanceOf(AggregateError)
    expect((error as AggregateError).errors).toEqual([
      expect.any(AgentGoneError),
      new Error('banco caiu'),
    ])
    expect(repos.data.runs.size).toBe(0)
  })

  it('a reply that cannot be posted is reported; the mentions still go', async () => {
    await mention(world.searchThread.id, 'vex', 1)
    await useCase.execute()
    finishReply(replies()[0]!.runId, 'Feito.')
    await mention(world.general.id, 'capri', 2)
    vi.spyOn(repos.feed, 'createPost').mockRejectedValueOnce(
      new Error('banco caiu'),
    )

    await expect(useCase.execute()).rejects.toThrow('banco caiu')

    expect(replies().map((r) => r.agentId)).toEqual(['vex', 'capri'])
  })

  it('mentions delivered by someone else meanwhile: the run is undone, quietly', async () => {
    await mention(world.searchThread.id, 'vex', 1)
    vi.spyOn(repos.feed, 'markMentionsDelivered').mockResolvedValueOnce(0)

    await expect(useCase.execute()).resolves.toBeUndefined()

    expect(repos.data.runs.size).toBe(0)
    expect(repos.data.commands.size).toBe(0)
    expect(replies()).toEqual([])
  })

  it('a thread (or the plan of its task) that is gone: nothing to answer', async () => {
    await mention(world.general.id, 'capri', 1)
    await mention(world.searchThread.id, 'vex', 2)
    repos.data.feedThreads.delete(world.general.id)
    repos.data.plans.delete(world.plan.id)

    await useCase.execute()

    expect(replies()).toEqual([])
    expect(repos.data.feedMentions.map((m) => m.deliveredRunId)).toEqual([
      null,
      null,
    ])
  })
})
