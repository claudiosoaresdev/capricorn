'use client'

import { useFormatter, useTranslations } from 'next-intl'

import type { SpendingState } from '@/lib/api/types'

/** Faixa do limite na API: de US$ 0,01 a US$ 1.000.000, no máximo 2 casas. */
export const LIMIT_MIN_USD = 0.01
export const LIMIT_MAX_USD = 1_000_000

/** Em 80% o limite avisa (`@capricorn/agents`). */
export const WARN_RATIO = 0.8

export type LimitInputError = 'required' | 'min' | 'max' | 'cents'

const hasCents = (value: number) => Math.round(value * 100) % 100 !== 0

/** Quanto do limite já foi (arredondado; passa de 100 quando estourou). */
export const percentOf = (spent: number, limit: number) =>
  Math.round((spent / limit) * 100)

/** O estado de um gasto diante de um limite, como a API calcula. */
export function stateOf(spent: number, limit: number): SpendingState {
  if (spent >= limit) return 'exhausted'
  if (spent >= WARN_RATIO * limit) return 'warning'
  return 'ok'
}

/**
 * Lê o valor digitado em US$ ("700", "1.234,50", "1234.5"): vírgula é a
 * casa decimal; sem vírgula, pontos em grupos de 3 são milhar.
 */
export function parseUsd(
  raw: string,
): { value: number } | { error: LimitInputError } {
  let text = raw.replace(/\s/g, '')
  if (text.includes(',')) text = text.replaceAll('.', '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replaceAll('.', '')
  if (!/^\d+(\.\d+)?$/.test(text)) return { error: 'required' }
  if ((text.split('.')[1] ?? '').length > 2) return { error: 'cents' }
  const value = Number(text)
  if (value < LIMIT_MIN_USD) return { error: 'min' }
  if (value > LIMIT_MAX_USD) return { error: 'max' }
  return { value }
}

/** Valores em dólar como o Paper: "US$ 1.240", com centavos só quando há ("US$ 77,50"). */
export function useMoney() {
  const t = useTranslations('limits')
  const format = useFormatter()
  const amount = (value: number) => {
    const digits = hasCents(value) ? 2 : 0
    return format.number(value, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  }
  return {
    /** "1.240" (sem o "US$"). */
    amount,
    /** "US$ 1.240". */
    usd: (value: number) => t('usd', { value: amount(value) }),
    /** Para o campo: "1234,5", sem separador de milhar. */
    input: (value: number) =>
      format.number(value, { useGrouping: false, maximumFractionDigits: 2 }),
  }
}

/** Nome do mês a partir do `label` da API (`2026-11` → "novembro"). */
export function useMonthName() {
  const format = useFormatter()
  return (label: string) => {
    const [year, month] = label.split('-').map(Number)
    return format.dateTime(new Date(Date.UTC(year!, month! - 1, 15)), {
      month: 'long',
      timeZone: 'UTC',
    })
  }
}

/** Cor da barra e do número de uso, por estado. */
export const TONE = {
  ok: {
    bar: '*:data-[slot=progress-indicator]:bg-text',
    text: 'text-text-muted',
  },
  warning: {
    bar: '*:data-[slot=progress-indicator]:bg-warn',
    text: 'font-semibold text-warn-text',
  },
  exhausted: {
    bar: '*:data-[slot=progress-indicator]:bg-danger',
    text: 'font-semibold text-danger-text',
  },
} as const

export const toneOf = (state: SpendingState) =>
  TONE[state === 'unlimited' ? 'ok' : state]
