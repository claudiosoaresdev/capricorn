import { beforeEach, describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'

import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { GetRunnerRequest } from './get-runner-request.use-case.js'

const NOW = new Date('2026-11-27T12:00:00Z')

let repos: ReturnType<typeof createInMemoryAgentRepositories>
let useCase: GetRunnerRequest

beforeEach(async () => {
  repos = createInMemoryAgentRepositories()
  useCase = new GetRunnerRequest({ ...repos, clock: { now: () => NOW } })
  await repos.runnerRequests.create({
    id: 'req-1',
    runnerId: 'runner-1',
    userId: 'user-ana',
    companyId: 'acme',
    kind: 'inspect',
    payload: { path: '/code/site' },
    createdAt: NOW,
    expiresAt: new Date(NOW.getTime() + 30_000),
  })
})

const get = (overrides: { userId?: string; companyId?: string; id?: string }) =>
  useCase.execute({
    userId: 'user-ana',
    companyId: 'acme',
    id: 'req-1',
    ...overrides,
  })

const notFound = new AuthError('not_found', 'Pedido não encontrado.')

describe('GetRunnerRequest', () => {
  it('pedido em andamento, sem resultado nem erro', async () => {
    expect(await get({})).toEqual({
      id: 'req-1',
      kind: 'inspect',
      status: 'pending',
      result: null,
      error: null,
    })
  })

  it('respondido: traz o resultado', async () => {
    await repos.runnerRequests.complete(
      'req-1',
      'runner-1',
      { status: 'done', result: { path: '/code/site', name: 'site' } },
      NOW,
    )

    expect(await get({})).toMatchObject({
      status: 'done',
      result: { path: '/code/site', name: 'site' },
      error: null,
    })
  })

  it('falhou: traz o código e a mensagem', async () => {
    await repos.runnerRequests.complete(
      'req-1',
      'runner-1',
      {
        status: 'failed',
        errorCode: 'FS_PERMISSION',
        errorMessage: 'Sem acesso.',
      },
      NOW,
    )

    expect(await get({})).toMatchObject({
      status: 'failed',
      result: null,
      error: { code: 'FS_PERMISSION', message: 'Sem acesso.' },
    })
  })

  it('falha sem mensagem gravada sai com mensagem vazia', async () => {
    repos.data.runnerRequests.get('req-1')!.status = 'failed'
    repos.data.runnerRequests.get('req-1')!.errorCode = 'invalid_reply'

    expect((await get({})).error).toEqual({
      code: 'invalid_reply',
      message: '',
    })
  })

  it('pendente depois do prazo sai como expired (runner caiu no meio)', async () => {
    repos.data.runnerRequests.get('req-1')!.expiresAt = NOW

    expect((await get({})).status).toBe('expired')
  })

  it.each([
    ['de outra pessoa', { userId: 'user-bia' }],
    ['de outra empresa', { companyId: 'beta' }],
    ['desconhecido', { id: 'req-9' }],
  ])('pedido %s → 404', async (_label, overrides) => {
    await expect(get(overrides)).rejects.toMatchObject(notFound)
  })
})
