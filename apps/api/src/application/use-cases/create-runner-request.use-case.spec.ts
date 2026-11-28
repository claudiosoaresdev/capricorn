import { beforeEach, describe, expect, it } from 'vitest'

import type { CloudCommand } from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'

import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { ConflictError } from '../errors.js'
import { RunHub } from '../services/run-hub.js'
import {
  CreateRunnerRequest,
  RUNNER_OFFLINE_MESSAGE,
  sendRunnerRequest,
} from './create-runner-request.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')

let repos: ReturnType<typeof createInMemoryAgentRepositories>
let hub: RunHub
let sent: CloudCommand[]
let useCase: CreateRunnerRequest
let sequence: number

const deps = () => ({
  ...repos,
  hub,
  clock: { now: () => NOW },
  ids: { next: () => `req-${++sequence}` },
})

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  hub = new RunHub()
  sent = []
  sequence = 0
  useCase = new CreateRunnerRequest(deps())
  await repos.runners.upsert({
    id: 'runner-1',
    companyId: 'acme',
    userId: 'user-ana',
    sessionId: 'session-1',
    name: 'Mac da Ana',
    lastSeenAt: NOW,
    connectedAt: NOW,
  })
})

const online = () => hub.attach('runner-1', { send: (c) => sent.push(c) })

const input = (
  request: { kind: 'pick' } | { kind: 'inspect'; path: string } = {
    kind: 'pick',
  },
  role: 'owner' | 'admin' | 'member' = 'owner',
) => ({
  ability: abilityOf(role),
  userId: 'user-ana',
  companyId: 'acme',
  request,
})

const offline = new ConflictError('runner_offline', RUNNER_OFFLINE_MESSAGE)

describe('CreateRunnerRequest', () => {
  it('pick grava o pedido (vence em 5 min) e manda folder.pick ao runner', async () => {
    online()

    expect(await useCase.execute(input())).toEqual({ id: 'req-1' })

    expect(repos.data.runnerRequests.get('req-1')).toMatchObject({
      runnerId: 'runner-1',
      userId: 'user-ana',
      companyId: 'acme',
      kind: 'pick',
      status: 'pending',
      payload: {},
      createdAt: NOW,
      expiresAt: new Date(NOW.getTime() + 300_000),
    })
    expect(sent).toEqual([
      {
        id: 'req-1',
        type: 'folder.pick',
        payload: { type: 'folder.pick', requestId: 'req-1' },
      },
    ])
  })

  it('inspect vence em 30 s e manda o caminho', async () => {
    online()

    await useCase.execute(
      input({ kind: 'inspect', path: '/code/site' }, 'admin'),
    )

    expect(repos.data.runnerRequests.get('req-1')).toMatchObject({
      kind: 'inspect',
      payload: { path: '/code/site' },
      expiresAt: new Date(NOW.getTime() + 30_000),
    })
    expect(sent).toEqual([
      {
        id: 'req-1',
        type: 'folder.inspect',
        payload: {
          type: 'folder.inspect',
          requestId: 'req-1',
          path: '/code/site',
        },
      },
    ])
  })

  it('o runner com outra empresa principal recebe o pedido desta empresa', async () => {
    await repos.runners.upsert({
      id: 'runner-1',
      companyId: 'beta',
      userId: 'user-ana',
      sessionId: 'session-1',
      name: 'Mac da Ana',
      lastSeenAt: NOW,
      connectedAt: NOW,
    })
    online()

    expect(await useCase.execute(input())).toEqual({ id: 'req-1' })
    expect(repos.data.runnerRequests.get('req-1')).toMatchObject({
      runnerId: 'runner-1',
      companyId: 'acme',
    })
  })

  it('sem runner ligado: 409 runner_offline e nenhum pedido gravado', async () => {
    await expect(useCase.execute(input())).rejects.toEqual(offline)
    await expect(useCase.execute(input())).rejects.toMatchObject({
      code: 'runner_offline',
      message: 'Ligue o runner neste computador para abrir uma pasta.',
    })

    expect(repos.data.runnerRequests.size).toBe(0)
  })

  it('Membro → 403, sem pedido', async () => {
    online()

    await expect(
      useCase.execute(input({ kind: 'pick' }, 'member')),
    ).rejects.toMatchObject(
      new AuthError('forbidden', 'Só Dono ou Admin abre projetos.'),
    )
    expect(repos.data.runnerRequests.size).toBe(0)
    expect(sent).toEqual([])
  })

  it('a entrega falhou (runner caiu agora): o pedido fica failed/runner_offline e sai 409', async () => {
    hub.attach('runner-1', {
      send: () => {
        throw new Error('socket fechado')
      },
    })

    await expect(useCase.execute(input())).rejects.toEqual(offline)

    expect(repos.data.runnerRequests.get('req-1')).toMatchObject({
      status: 'failed',
      errorCode: 'runner_offline',
      errorMessage: RUNNER_OFFLINE_MESSAGE,
      completedAt: NOW,
    })
  })
})

describe('sendRunnerRequest', () => {
  it('link manda project.link com projeto, empresa e caminho (vence em 30 s)', async () => {
    online()

    const created = await sendRunnerRequest(deps(), {
      runnerId: 'runner-1',
      userId: 'user-ana',
      companyId: 'acme',
      kind: 'link',
      payload: { projectId: 'p1', companyId: 'acme', path: '/code/site' },
    })

    expect(created).toEqual({ id: 'req-1' })
    expect(repos.data.runnerRequests.get('req-1')).toMatchObject({
      kind: 'link',
      payload: { projectId: 'p1', companyId: 'acme', path: '/code/site' },
      expiresAt: new Date(NOW.getTime() + 30_000),
    })
    expect(sent).toEqual([
      {
        id: 'req-1',
        type: 'project.link',
        payload: {
          type: 'project.link',
          requestId: 'req-1',
          projectId: 'p1',
          companyId: 'acme',
          path: '/code/site',
        },
      },
    ])
  })
})
