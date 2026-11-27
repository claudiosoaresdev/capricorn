import { beforeEach, describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'

import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { RunHub } from '../services/run-hub.js'
import { GetMyRunner } from './get-my-runner.use-case.js'

let repos: ReturnType<typeof createInMemoryAgentRepositories>
let hub: RunHub
let useCase: GetMyRunner

const seedRunner = (
  id: string,
  lastSeenAt: string,
  overrides: { userId?: string; companyId?: string } = {},
) =>
  repos.runners.upsert({
    id,
    companyId: overrides.companyId ?? 'acme',
    userId: overrides.userId ?? 'user-ana',
    sessionId: `session-${id}`,
    name: `Mac ${id}`,
    lastSeenAt: new Date(lastSeenAt),
    connectedAt: null,
  })

const online = (runnerId: string) =>
  hub.attach(runnerId, { send: () => undefined })

beforeEach(() => {
  repos = createInMemoryAgentRepositories()
  hub = new RunHub()
  useCase = new GetMyRunner({ ...repos, hub })
})

const input = (role: 'owner' | 'admin' | 'member' = 'owner') => ({
  ability: abilityOf(role),
  userId: 'user-ana',
  companyId: 'acme',
})

describe('GetMyRunner', () => {
  it('o runner ligado da pessoa, o visto por último entre os ligados', async () => {
    await seedRunner('runner-old', '2026-11-27T10:00:00Z')
    await seedRunner('runner-new', '2026-11-27T11:00:00Z')
    await seedRunner('runner-off', '2026-11-27T12:00:00Z')
    online('runner-old')
    online('runner-new')

    expect(await useCase.execute(input())).toEqual({
      id: 'runner-new',
      name: 'Mac runner-new',
      online: true,
    })
  })

  it('runners ligados de outra pessoa não contam', async () => {
    await seedRunner('runner-bia', '2026-11-27T10:00:00Z', {
      userId: 'user-bia',
    })
    online('runner-bia')

    expect(await useCase.execute(input('admin'))).toBeNull()
  })

  it('o runner da pessoa com outra empresa principal atende esta empresa também', async () => {
    await seedRunner('runner-beta', '2026-11-27T10:00:00Z', {
      companyId: 'beta',
    })
    online('runner-beta')

    expect(await useCase.execute(input('admin'))).toEqual({
      id: 'runner-beta',
      name: 'Mac runner-beta',
      online: true,
    })
  })

  it('sem runner ligado → null', async () => {
    await seedRunner('runner-off', '2026-11-27T12:00:00Z')

    expect(await useCase.execute(input())).toBeNull()
  })

  it('Membro não abre pasta → 403', async () => {
    await expect(useCase.execute(input('member'))).rejects.toMatchObject(
      new AuthError('forbidden', 'Só Dono ou Admin abre projetos.'),
    )
  })
})
