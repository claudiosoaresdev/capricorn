import {
  type Sector,
  type SpendingState,
  spendingState,
} from '@capricorn/agents'
import { AuthError } from '@capricorn/auth'
import type { SpendingRepository, TeamRepository } from '@capricorn/database'
import { agentIconFor } from '@capricorn/design-tokens'

import type { ClockPort } from '../ports/outbound/clock.port.js'
import {
  companyMonth,
  type CompanyTimeZones,
} from '../services/spending-gate.js'

/** Quantos agentes aparecem no "quem mais gastou". */
export const TOP_AGENTS = 3

const DAY_MS = 86_400_000

export const COMPANY_NOT_FOUND_MESSAGE = 'Empresa não encontrada.'

/** Os gastos do mês como a tela vê (valores em US$ com até 2 casas, datas em ISO). */
export interface SpendingView {
  month: { label: string; startsAt: string; renewsAt: string; daysLeft: number }
  company: {
    name: string
    limitUsd: number | null
    spentUsd: number
    state: SpendingState
    averagePerDayUsd: number
  }
  /** Por tipo de custo. Hoje tudo é `claudeCli` (estimativa do Claude Code). */
  byKind: { models: number; claudeCli: number; media: number }
  squads: {
    id: string
    name: string
    sector: Sector
    limitUsd: number | null
    spentUsd: number
    state: SpendingState
  }[]
  topAgents: {
    id: string
    name: string
    iconFace: number
    iconScheme: 'a' | 'b'
    spentUsd: number
  }[]
}

export interface GetSpendingDeps {
  readonly spending: Pick<
    SpendingRepository,
    'listLimits' | 'sumByCompany' | 'sumBySquad' | 'topAgents'
  >
  readonly teams: Pick<TeamRepository, 'listTree'>
  readonly companies: CompanyTimeZones
  readonly clock: ClockPort
}

const usd = (value: number) => Math.round(value * 100) / 100

/**
 * Os limites e o gasto do mês da empresa (spec 14.2): o mês no fuso dela, a empresa, cada squad
 * (com ou sem limite) e os agentes que mais gastaram. Qualquer pessoa da empresa lê.
 */
export class GetSpending {
  constructor(private readonly deps: GetSpendingDeps) {}

  execute(input: { readonly companyId: string }): Promise<SpendingView> {
    return loadSpendingView(this.deps, input.companyId)
  }
}

/** A visão dos gastos agora (reusada por quem muda um limite). */
export async function loadSpendingView(
  deps: GetSpendingDeps,
  companyId: string,
): Promise<SpendingView> {
  const company = await deps.companies.findById(companyId)
  if (!company) throw new AuthError('not_found', COMPANY_NOT_FOUND_MESSAGE)
  const now = deps.clock.now()
  const month = companyMonth(company, now)
  const { start, end } = month
  const [limits, spent, bySquad, top, teams] = await Promise.all([
    deps.spending.listLimits(companyId),
    deps.spending.sumByCompany(companyId, start, end),
    deps.spending.sumBySquad(companyId, start, end),
    deps.spending.topAgents(companyId, start, end, TOP_AGENTS),
    deps.teams.listTree(companyId),
  ])
  const limitOf = (squadId: string | null) =>
    limits.find((l) => l.squadId === squadId)?.amountUsd ?? null
  const companyLimit = limitOf(null)
  // dias do mês já passados, contando hoje
  const daysElapsed = Math.floor((now.getTime() - start.getTime()) / DAY_MS) + 1

  return {
    month: {
      label: month.label,
      startsAt: start.toISOString(),
      renewsAt: end.toISOString(),
      daysLeft: month.daysLeft,
    },
    company: {
      name: company.name,
      limitUsd: companyLimit,
      spentUsd: usd(spent),
      state: spendingState(spent, companyLimit),
      averagePerDayUsd: usd(spent / daysElapsed),
    },
    byKind: { models: 0, claudeCli: usd(spent), media: 0 },
    squads: teams.flatMap((team) =>
      team.squads.map((squad) => {
        const limitUsd = limitOf(squad.id)
        const squadSpent = bySquad.get(squad.id) ?? 0
        return {
          id: squad.id,
          name: squad.name,
          sector: team.sector,
          limitUsd,
          spentUsd: usd(squadSpent),
          state: spendingState(squadSpent, limitUsd),
        }
      }),
    ),
    topAgents: top.map((agent) => {
      const icon =
        agent.iconFace !== null && agent.iconScheme !== null
          ? { face: agent.iconFace, scheme: agent.iconScheme as 'a' | 'b' }
          : agentIconFor(agent.agentId)
      return {
        id: agent.agentId,
        name: agent.name,
        iconFace: icon.face,
        iconScheme: icon.scheme,
        spentUsd: usd(agent.spentUsd),
      }
    }),
  }
}
