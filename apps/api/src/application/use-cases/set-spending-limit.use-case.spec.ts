import { beforeEach, describe, expect, it } from 'vitest'

import { AuthError } from '@capricorn/auth'
import { RecordingAuditLog } from '@capricorn/auth/testing'
import type { Role } from '@capricorn/authz'

import { seedSquad } from '../../testing/hiring-world.js'
import {
  createInMemoryAgentRepositories,
  type InMemoryAgentRepositories,
} from '../../testing/in-memory-agent-repositories.js'
import { abilityOf } from '../../testing/people.js'
import { companiesOf } from '../../testing/spending-world.js'
import { UnprocessableError } from '../errors.js'
import { SetSpendingLimit } from './set-spending-limit.use-case.js'

const NOW = new Date('2026-11-25T15:00:00Z')

let repos: InMemoryAgentRepositories
let audit: RecordingAuditLog
let useCase: SetSpendingLimit

beforeEach(() => {
  audit = new RecordingAuditLog()
  repos = createInMemoryAgentRepositories({ audit })
  useCase = new SetSpendingLimit({
    ...repos,
    companies: companiesOf({ id: 'acme', name: 'Acme' }),
    audit,
    clock: { now: () => NOW },
  })
  seedSquad(repos, { id: 'docs', name: 'Squad Docs', sector: 'technology' })
  seedSquad(repos, {
    id: 'beta-squad',
    name: 'Beta',
    sector: 'technology',
    companyId: 'beta',
  })
})

const set = (
  squadId: string | null,
  amountUsd: number | null,
  role: Role = 'owner',
) =>
  useCase.execute({
    ability: abilityOf(role),
    userId: 'user-ana',
    companyId: 'acme',
    squadId,
    amountUsd,
  })

describe('SetSpendingLimit', () => {
  it('Dono grava o limite da empresa e recebe a visão atualizada, com auditoria de/para', async () => {
    const view = await set(null, 100)

    expect(view.company.limitUsd).toBe(100)
    expect(view.company.state).toBe('ok')
    expect(await repos.spending.listLimits('acme')).toEqual([
      { squadId: null, amountUsd: 100 },
    ])
    expect(audit.events).toEqual([
      {
        companyId: 'acme',
        actorType: 'person',
        actorId: 'user-ana',
        action: 'limit.updated',
        subjectType: 'Company',
        subjectId: 'acme',
        outcome: 'success',
        metadata: { scope: 'company', fromUsd: null, toUsd: 100 },
      },
    ])
  })

  it('Admin grava o limite do squad; trocar registra o valor anterior', async () => {
    await set('docs', 10, 'admin')
    const view = await set('docs', 20, 'admin')

    expect(view.squads.find((s) => s.id === 'docs')?.limitUsd).toBe(20)
    expect(
      audit.events.map((e) => [e.subjectType, e.subjectId, e.metadata]),
    ).toEqual([
      [
        'Squad',
        'docs',
        { scope: 'squad', squadId: 'docs', fromUsd: null, toUsd: 10 },
      ],
      [
        'Squad',
        'docs',
        { scope: 'squad', squadId: 'docs', fromUsd: 10, toUsd: 20 },
      ],
    ])
  })

  it('null apaga o limite', async () => {
    await set(null, 100)
    const view = await set(null, null)

    expect(view.company.limitUsd).toBe(null)
    expect(view.company.state).toBe('unlimited')
    expect(await repos.spending.listLimits('acme')).toEqual([])
    expect(audit.events.at(-1)?.metadata).toEqual({
      scope: 'company',
      fromUsd: 100,
      toUsd: null,
    })
  })

  it('membro → 403 forbidden, sem gravar nada', async () => {
    await expect(set(null, 100, 'member')).rejects.toEqual(
      new AuthError('forbidden', 'Só Dono ou Admin mudam limites.'),
    )
    expect(await repos.spending.listLimits('acme')).toEqual([])
    expect(audit.events).toEqual([])
  })

  it('squad de outra empresa (ou inexistente) → 404', async () => {
    for (const squadId of ['beta-squad', 'nada']) {
      await expect(set(squadId, 10)).rejects.toEqual(
        new AuthError('not_found', 'Squad não encontrado.'),
      )
    }
    expect(await repos.spending.listLimits('beta')).toEqual([])
  })

  it('squad acima do limite da empresa → 422 limit_above_company', async () => {
    await set(null, 1234.5)

    const error = await set('docs', 1234.51).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(UnprocessableError)
    expect(error).toMatchObject({
      code: 'limit_above_company',
      message: 'Não pode passar de US$ 1.234,50, o limite da empresa.',
    })
    expect(await repos.spending.listLimits('acme')).toEqual([
      { squadId: null, amountUsd: 1234.5 },
    ])
  })

  it('squad igual ao limite da empresa pode; sem limite da empresa, qualquer valor', async () => {
    await set('docs', 5000)
    await set(null, 100)
    await set('docs', 100)

    expect(await repos.spending.listLimits('acme')).toEqual([
      { squadId: 'docs', amountUsd: 100 },
      { squadId: null, amountUsd: 100 },
    ])
  })

  it('baixar a empresa abaixo de algum squad é permitido', async () => {
    await set(null, 100)
    await set('docs', 80)

    const view = await set(null, 50)

    expect(view.company.limitUsd).toBe(50)
    expect(view.squads.find((s) => s.id === 'docs')?.limitUsd).toBe(80)
  })

  it('apagar o limite do squad não confere o da empresa', async () => {
    await set('docs', 10)
    await set(null, 5)

    const view = await set('docs', null)

    expect(view.squads.find((s) => s.id === 'docs')?.limitUsd).toBe(null)
  })
})
