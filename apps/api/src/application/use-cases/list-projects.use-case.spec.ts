import { describe, expect, it } from 'vitest'

import type { Role } from '@capricorn/authz'
import type { ProjectListRow } from '@capricorn/database'

import { createInMemoryAgentRepositories } from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { RunHub } from '../services/run-hub.js'
import { ListProjects } from './list-projects.use-case.js'

const SEEN = new Date('2026-11-27T10:00:00Z')

const row = (overrides: Partial<ProjectListRow> = {}): ProjectListRow => ({
  id: 'p1',
  name: 'Site',
  path: '/code/site',
  runnerId: 'runner-1',
  runnerLastSeenAt: SEEN,
  runningRuns: 0,
  pendingApprovals: 0,
  ...overrides,
})

/** `ListProjects` sobre linhas prontas; `online` liga o `runner-1` no hub. */
function withRows(rows: ProjectListRow[], { online = false } = {}) {
  const hub = new RunHub()
  if (online) hub.attach('runner-1', { send: () => undefined })
  const calls: (readonly string[] | 'all')[] = []
  const useCase = new ListProjects({
    projects: {
      listForCompany: (_companyId, projectIds) => {
        calls.push(projectIds)
        return Promise.resolve(rows)
      },
    },
    hub,
  })
  return { useCase, calls }
}

const list = (useCase: ListProjects, role: Role = 'owner') =>
  useCase.execute({
    ability: abilityOf(role),
    companyId: 'acme',
    projectIds: ['p1'],
  })

describe('ListProjects', () => {
  it.each(['owner', 'admin'] as const)(
    '%s vê todos os projetos da empresa',
    async (role) => {
      const { useCase, calls } = withRows([])

      await list(useCase, role)

      expect(calls).toEqual(['all'])
    },
  )

  it('Membro só vê os projetos dele', async () => {
    const repos = createInMemoryAgentRepositories()
    await repos.projects.create({ id: 'p1', companyId: 'acme', name: 'Site' })
    await repos.projects.create({ id: 'p2', companyId: 'acme', name: 'Loja' })
    await repos.projects.create({ id: 'p3', companyId: 'outra', name: 'X' })
    const useCase = new ListProjects({ ...repos, hub: new RunHub() })

    const projects = await list(useCase, 'member')

    expect(projects).toEqual([
      {
        id: 'p1',
        name: 'Site',
        path: null,
        situation: { kind: 'no_computer' },
      },
    ])
  })

  it('pedido no Sua vez ganha de agente trabalhando', async () => {
    const { useCase } = withRows(
      [row({ pendingApprovals: 2, runningRuns: 3 })],
      {
        online: true,
      },
    )

    const [project] = await list(useCase)

    expect(project).toEqual({
      id: 'p1',
      name: 'Site',
      path: '/code/site',
      situation: { kind: 'your_turn', count: 2 },
    })
  })

  it('agentes trabalhando', async () => {
    const { useCase } = withRows([row({ runningRuns: 3 })])

    const [project] = await list(useCase)

    expect(project?.situation).toEqual({ kind: 'working', count: 3 })
  })

  it('sem runner ligado ao projeto → sem computador', async () => {
    const { useCase } = withRows([
      row({ path: null, runnerId: null, runnerLastSeenAt: null }),
    ])

    const [project] = await list(useCase)

    expect(project).toMatchObject({
      path: null,
      situation: { kind: 'no_computer' },
    })
  })

  it('runner ligado e nada acontecendo → em dia', async () => {
    const { useCase } = withRows([row()], { online: true })

    const [project] = await list(useCase)

    expect(project?.situation).toEqual({ kind: 'up_to_date' })
  })

  it('runner desligado → parado desde a última vez que apareceu', async () => {
    const { useCase } = withRows([row()])

    const [project] = await list(useCase)

    expect(project?.situation).toEqual({
      kind: 'stopped',
      since: '2026-11-27T10:00:00.000Z',
    })
  })

  it('runner desligado sem registro de quando apareceu → parado sem data', async () => {
    const { useCase } = withRows([row({ runnerLastSeenAt: null })])

    const [project] = await list(useCase)

    expect(project?.situation).toEqual({ kind: 'stopped', since: null })
  })
})
