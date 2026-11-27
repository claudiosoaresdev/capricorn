import { beforeEach, describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'
import { agentIconFor } from '@capricorn/design-tokens'

import { seedAgent, seedSquad } from '../../testing/hiring-world.js'
import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import { companiesOf, seedSpend } from '../../testing/spending-world.js'
import { GetSpending } from './get-spending.use-case.js'

// 25/11/2026 às 12h em São Paulo: 25º dia do mês, faltam 5,5 dias
const NOW = new Date('2026-11-25T15:00:00Z')

let repos: InMemoryAgentRepositories
let useCase: GetSpending

beforeEach(() => {
  repos = createInMemoryAgentRepositories()
  useCase = new GetSpending({
    ...repos,
    companies: companiesOf({ id: 'acme', name: 'Acme' }),
    clock: { now: () => NOW },
  })
  seedSquad(repos, { id: 'docs', name: 'Squad Docs', sector: 'technology' })
  seedSquad(repos, { id: 'busca', name: 'Squad Busca', sector: 'marketing' })
  seedSquad(repos, {
    id: 'beta-squad',
    name: 'Beta',
    sector: 'technology',
    companyId: 'beta',
  })
  seedAgent(repos, { id: 'capri', name: 'Capri', iconFace: 9, iconScheme: 'a' })
  seedAgent(repos, { id: 'iara', name: 'Iara', squadId: 'docs' })
  seedAgent(repos, { id: 'kim', name: 'Kim', squadId: 'busca' })
  seedAgent(repos, { id: 'leo', name: 'Leo', squadId: 'busca' })
})

const setLimit = (squadId: string | null, amountUsd: number) =>
  repos.spending.setLimit({
    companyId: 'acme',
    squadId,
    amountUsd,
    userId: 'u1',
    now: NOW,
  })

describe('GetSpending', () => {
  it('o mês, a empresa, os squads e os 3 agentes que mais gastaram', async () => {
    await setLimit(null, 100)
    await setLimit('docs', 10)
    seedSpend(repos, { usd: 8.006, squadId: 'docs', agentId: 'iara' })
    seedSpend(repos, { usd: 12.5, agentId: 'capri' })
    seedSpend(repos, { usd: 4, squadId: 'busca', agentId: 'kim' })
    seedSpend(repos, { usd: 1, squadId: 'busca', agentId: 'leo' })
    // mês passado e outra empresa não contam
    seedSpend(repos, {
      usd: 500,
      squadId: 'docs',
      agentId: 'iara',
      at: new Date('2026-10-31T12:00:00Z'),
    })
    seedSpend(repos, { usd: 70, companyId: 'beta', squadId: 'beta-squad' })

    const view = await useCase.execute({ companyId: 'acme' })

    expect(view).toEqual({
      month: {
        label: '2026-11',
        startsAt: '2026-11-01T03:00:00.000Z',
        renewsAt: '2026-12-01T03:00:00.000Z',
        daysLeft: 6,
      },
      company: {
        name: 'Acme',
        limitUsd: 100,
        spentUsd: 25.51,
        state: 'ok',
        // 25,506 em 25 dias
        averagePerDayUsd: 1.02,
      },
      byKind: { models: 0, claudeCli: 25.51, media: 0 },
      squads: [
        {
          id: 'docs',
          name: 'Squad Docs',
          sector: 'technology',
          limitUsd: 10,
          spentUsd: 8.01,
          state: 'warning',
        },
        {
          id: 'busca',
          name: 'Squad Busca',
          sector: 'marketing',
          limitUsd: null,
          spentUsd: 5,
          state: 'unlimited',
        },
      ],
      topAgents: [
        {
          id: 'capri',
          name: 'Capri',
          iconFace: 9,
          iconScheme: 'a',
          spentUsd: 12.5,
        },
        {
          id: 'iara',
          name: 'Iara',
          iconFace: agentIconFor('iara').face,
          iconScheme: agentIconFor('iara').scheme,
          spentUsd: 8.01,
        },
        {
          id: 'kim',
          name: 'Kim',
          iconFace: agentIconFor('kim').face,
          iconScheme: agentIconFor('kim').scheme,
          spentUsd: 4,
        },
      ],
    })
  })

  it('sem limites e sem gasto: tudo ilimitado e zerado', async () => {
    const view = await useCase.execute({ companyId: 'acme' })

    expect(view.company).toEqual({
      name: 'Acme',
      limitUsd: null,
      spentUsd: 0,
      state: 'unlimited',
      averagePerDayUsd: 0,
    })
    expect(view.squads.map((s) => [s.id, s.spentUsd, s.state])).toEqual([
      ['docs', 0, 'unlimited'],
      ['busca', 0, 'unlimited'],
    ])
    expect(view.topAgents).toEqual([])
  })

  it('no primeiro dia a média é o gasto do dia', async () => {
    useCase = new GetSpending({
      ...repos,
      companies: companiesOf({ id: 'acme', name: 'Acme' }),
      // 1º/11 às 00h00 em ponto, em São Paulo
      clock: { now: () => new Date('2026-11-01T03:00:00Z') },
    })
    seedSpend(repos, {
      usd: 3,
      agentId: 'capri',
      at: new Date('2026-11-01T03:00:00Z'),
    })

    const view = await useCase.execute({ companyId: 'acme' })

    expect(view.company.averagePerDayUsd).toBe(3)
    expect(view.month.daysLeft).toBe(30)
  })

  it('empresa no limite: exhausted', async () => {
    await setLimit(null, 10)
    seedSpend(repos, { usd: 10, agentId: 'capri' })

    const view = await useCase.execute({ companyId: 'acme' })

    expect(view.company.state).toBe('exhausted')
  })

  it('empresa inexistente → 404', async () => {
    await expect(useCase.execute({ companyId: 'nada' })).rejects.toEqual(
      new AuthError('not_found', 'Empresa não encontrada.'),
    )
  })
})
