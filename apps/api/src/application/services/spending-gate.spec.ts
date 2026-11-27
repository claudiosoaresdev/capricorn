import { beforeEach, describe, expect, it } from 'vitest'

import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import { companiesOf, seedSpend } from '../../testing/spending-world.js'
import { PaymentRequiredError } from '../errors.js'
import { assertCanSpend } from './spending-gate.js'

const NOW = new Date('2026-11-27T15:00:00Z')

let repos: InMemoryAgentRepositories

beforeEach(() => {
  repos = createInMemoryAgentRepositories()
})

const setLimit = (squadId: string | null, amountUsd: number) =>
  repos.spending.setLimit({
    companyId: 'acme',
    squadId,
    amountUsd,
    userId: 'u1',
    now: NOW,
  })

const check = (
  squad: { id: string; name: string | null } | null,
  companies = companiesOf({ id: 'acme', name: 'Acme' }),
) =>
  assertCanSpend(
    { spending: repos.spending, companies },
    {
      companyId: 'acme',
      squadId: squad?.id ?? null,
      squadName: squad?.name ?? null,
      now: NOW,
    },
  )

describe('assertCanSpend', () => {
  it('sem limite nenhum, segue', async () => {
    seedSpend(repos, { usd: 1_000, squadId: 'docs' })
    await expect(check({ id: 'docs', name: 'Squad Docs' })).resolves.toBe(
      undefined,
    )
  })

  it('empresa em 100% → 402 spending_limit_reached para todos', async () => {
    await setLimit(null, 50)
    seedSpend(repos, { usd: 30, squadId: 'docs' })
    seedSpend(repos, { usd: 20 })

    for (const squad of [{ id: 'docs', name: 'Squad Docs' }, null]) {
      const error = await check(squad).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(PaymentRequiredError)
      expect(error).toMatchObject({
        code: 'spending_limit_reached',
        message: 'Os agentes pararam: o limite do mês da empresa acabou.',
      })
    }
  })

  it('empresa abaixo de 100% segue (80% é só alerta)', async () => {
    await setLimit(null, 50)
    seedSpend(repos, { usd: 49.99 })
    await expect(check(null)).resolves.toBe(undefined)
  })

  it('squad em 100% → 402 para os agentes dele; outro squad e quem não tem squad seguem', async () => {
    await setLimit('docs', 10)
    seedSpend(repos, { usd: 10, squadId: 'docs' })

    await expect(
      check({ id: 'docs', name: 'Squad Docs' }),
    ).rejects.toMatchObject({
      code: 'spending_limit_reached',
      message: 'Os agentes de Squad Docs pararam: o limite do mês acabou.',
    })
    await expect(check({ id: 'busca', name: 'Squad Busca' })).resolves.toBe(
      undefined,
    )
    await expect(check(null)).resolves.toBe(undefined)
  })

  it('squad com limite e sem gasto segue', async () => {
    await setLimit('docs', 10)
    await expect(check({ id: 'docs', name: 'Squad Docs' })).resolves.toBe(
      undefined,
    )
  })

  it('squad sem nome: a mensagem usa o id', async () => {
    await setLimit('docs', 10)
    seedSpend(repos, { usd: 10, squadId: 'docs' })
    await expect(check({ id: 'docs', name: null })).rejects.toMatchObject({
      message: 'Os agentes de docs pararam: o limite do mês acabou.',
    })
  })

  it('gasto do mês passado não conta', async () => {
    await setLimit(null, 10)
    await setLimit('docs', 10)
    // 31/10 às 23h em São Paulo (02h UTC de 1º/11): ainda é outubro
    seedSpend(repos, {
      usd: 100,
      squadId: 'docs',
      at: new Date('2026-11-01T02:00:00Z'),
    })
    await expect(check({ id: 'docs', name: 'Squad Docs' })).resolves.toBe(
      undefined,
    )
  })

  it('o mês fecha no fuso da empresa', async () => {
    await setLimit(null, 10)
    // 1º/11 às 01h UTC: em Tóquio já é novembro; em São Paulo, outubro
    seedSpend(repos, { usd: 10, at: new Date('2026-11-01T01:00:00Z') })

    await expect(check(null)).resolves.toBe(undefined)
    await expect(
      check(
        null,
        companiesOf({ id: 'acme', name: 'Acme', timeZone: 'Asia/Tokyo' }),
      ),
    ).rejects.toBeInstanceOf(PaymentRequiredError)
  })

  it('empresa não encontrada: usa o fuso padrão (São Paulo)', async () => {
    await setLimit(null, 10)
    seedSpend(repos, { usd: 10 })
    await expect(check(null, companiesOf())).rejects.toBeInstanceOf(
      PaymentRequiredError,
    )
  })
})
