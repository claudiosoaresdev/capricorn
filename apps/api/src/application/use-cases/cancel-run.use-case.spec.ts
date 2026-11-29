import { beforeEach, describe, expect, it } from 'vitest'

import type { CloudCommand } from '@capricorn/agents'

import { seedAgentWorld } from '../../testing/agent-world.js'
import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { RunHub } from '../services/run-hub.js'
import { CancelRun } from './cancel-run.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')

let repos: ReturnType<typeof createInMemoryAgentRepositories>
let hub: RunHub
let useCase: CancelRun
let chatId: string

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  hub = new RunHub()
  useCase = new CancelRun({
    ...repos,
    hub,
    clock: { now: () => NOW },
    ids: { next: () => 'cmd-1' },
  })
  await seedAgentWorld(repos)
  chatId = (
    await repos.chats.findOrCreate({
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      userId: 'user-ana',
    })
  ).id
  await repos.runs.create({
    id: 'run-1',
    companyId: 'acme',
    projectId: 'p1',
    agentId: 'agent-1',
    chatId,
  })
})

const input = (
  overrides: Partial<Parameters<CancelRun['execute']>[0]> = {},
) => ({
  ability: abilityOf('owner'),
  userId: 'user-ana',
  companyId: 'acme',
  projectId: 'p1',
  agentId: 'agent-1',
  runId: 'run-1',
  ...overrides,
})

const cancelCommand: CloudCommand = {
  id: 'cmd-1',
  type: 'run.cancel',
  payload: { type: 'run.cancel', runId: 'run-1' },
}

describe('CancelRun', () => {
  it('cancel enqueues run.cancel (runner offline)', async () => {
    await useCase.execute(input())

    expect(await repos.cloudCommands.listPending('runner-1')).toEqual([
      { ...cancelCommand, runnerId: 'runner-1', createdAt: NOW },
    ])
  })

  it('online runner gets the command right away', async () => {
    const sent: CloudCommand[] = []
    hub.attach('runner-1', { send: (command) => sent.push(command) })

    await useCase.execute(input())

    expect(sent).toEqual([cancelCommand])
    expect(repos.data.commands.size).toBe(1)
  })

  it.each(['completed', 'failed', 'cancelled'] as const)(
    'run already %s: nothing to cancel (idempotent)',
    async (status) => {
      await repos.runs.update('run-1', { status })

      await useCase.execute(input())

      expect(repos.data.commands.size).toBe(0)
    },
  )

  it('project that lost its runner: nothing to send', async () => {
    repos.data.projectRunners.delete('p1')

    await useCase.execute(input())

    expect(repos.data.commands.size).toBe(0)
  })

  it.each([
    ['unknown run', { runId: 'nada' }],
    ['run of another agent', { agentId: 'agent-2' }],
    ['run of another person', { userId: 'user-bia' }],
    ['member outside project', { ability: abilityOf('member', []) }],
  ])('%s gets 404', async (_name, overrides) => {
    await expect(useCase.execute(input(overrides))).rejects.toMatchObject({
      code: 'not_found',
    })
    expect(repos.data.commands.size).toBe(0)
  })

  it('run in the chat of another person (who also talks to the agent) gets 404', async () => {
    await repos.chats.findOrCreate({
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      userId: 'user-bia',
    })

    await expect(
      useCase.execute(input({ userId: 'user-bia' })),
    ).rejects.toMatchObject({ code: 'not_found' })
  })

  it('run of another project gets 404 (execução não encontrada)', async () => {
    await repos.runs.create({
      id: 'run-p2',
      companyId: 'acme',
      projectId: 'p2',
      agentId: 'agent-1',
      chatId,
    })

    await expect(
      useCase.execute(input({ runId: 'run-p2' })),
    ).rejects.toMatchObject({
      code: 'not_found',
      message: 'Execução não encontrada.',
    })
  })

  it('a task run of the agent (no chat) gets 404 and is never cancelled from the chat', async () => {
    await repos.runs.create({
      id: 'run-task',
      companyId: 'acme',
      projectId: 'p1',
      agentId: 'agent-1',
      chatId: null,
      taskId: 't1',
      taskRole: 'work',
    })

    await expect(
      useCase.execute(input({ runId: 'run-task' })),
    ).rejects.toMatchObject({ code: 'not_found' })
    expect(repos.data.commands.size).toBe(0)
  })
})
