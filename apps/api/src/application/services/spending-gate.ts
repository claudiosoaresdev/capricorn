import { spendingState } from '@capricorn/agents'
import type { SpendingRepository } from '@capricorn/database'

import { PaymentRequiredError } from '../errors.js'
import { type MonthWindow, monthWindow } from './month-window.js'

/** Fuso de quem não tem um gravado (o padrão do banco). */
export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo'

export const COMPANY_LIMIT_REACHED_MESSAGE =
  'Os agentes pararam: o limite do mês da empresa acabou.'

export const squadLimitReachedMessage = (squad: string) =>
  `Os agentes de ${squad} pararam: o limite do mês acabou.`

/** A empresa com o fuso que fecha o mês (o repositório do banco devolve; o do auth, não). */
export interface CompanyWithTimeZone {
  readonly name: string
  readonly timeZone?: string
}

export interface CompanyTimeZones {
  findById(id: string): Promise<CompanyWithTimeZone | null>
}

/** O mês corrente no fuso da empresa (sem empresa ou sem fuso: São Paulo). */
export function companyMonth(
  company: CompanyWithTimeZone | null,
  now: Date,
): MonthWindow {
  return monthWindow(now, company?.timeZone ?? DEFAULT_TIME_ZONE)
}

export interface SpendingGateDeps {
  readonly spending: Pick<
    SpendingRepository,
    'listLimits' | 'sumByCompany' | 'sumBySquad'
  >
  readonly companies: CompanyTimeZones
}

export interface SpendingGateInput {
  readonly companyId: string
  /** Squad do agente; `null` (ex.: a Capri) só responde ao limite da empresa. */
  readonly squadId: string | null
  readonly squadName: string | null
  readonly now: Date
}

/**
 * "Sem crédito" (spec 14.2): com o gasto do mês em 100% do limite da empresa ou do squad do
 * agente, a ação que custaria dinheiro para com 402 `spending_limit_reached`. Vale o primeiro
 * limite que bater (a empresa é conferida antes). 80% é só alerta: segue.
 */
export async function assertCanSpend(
  deps: SpendingGateDeps,
  input: SpendingGateInput,
): Promise<void> {
  const { companyId, squadId, now } = input
  const limits = await deps.spending.listLimits(companyId)
  const companyLimit = limits.find((l) => l.squadId === null)
  const squadLimit =
    squadId === null ? undefined : limits.find((l) => l.squadId === squadId)
  // sem limite que se aplique, nem soma o gasto
  if (!companyLimit && !squadLimit) return

  const { start, end } = companyMonth(
    await deps.companies.findById(companyId),
    now,
  )
  if (companyLimit) {
    const spent = await deps.spending.sumByCompany(companyId, start, end)
    if (spendingState(spent, companyLimit.amountUsd) === 'exhausted') {
      throw new PaymentRequiredError(
        'spending_limit_reached',
        COMPANY_LIMIT_REACHED_MESSAGE,
      )
    }
  }
  if (squadLimit) {
    const bySquad = await deps.spending.sumBySquad(companyId, start, end)
    const spent = bySquad.get(squadLimit.squadId!) ?? 0
    if (spendingState(spent, squadLimit.amountUsd) === 'exhausted') {
      throw new PaymentRequiredError(
        'spending_limit_reached',
        squadLimitReachedMessage(input.squadName ?? squadLimit.squadId!),
      )
    }
  }
}
