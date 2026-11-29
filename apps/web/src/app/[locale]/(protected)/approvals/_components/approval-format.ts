'use client'

import { useFormatter, useNow, useTranslations } from 'next-intl'

import { addDays, isSameDay, subDays } from 'date-fns'

import type { ApprovalItem } from '@/lib/api/types'

/** Um pedido expira em 24 h; a partir de 20 h o aviso fica amarelo (`@capricorn/agents`). */
export const APPROVAL_WARN_MS = 72_000_000
export const APPROVAL_TTL_MS = 86_400_000
/** Janela para desfazer uma aprovação (`@capricorn/agents`). */
export const UNDO_WINDOW_S = 30

const HOUR_MS = 3_600_000
const twoDigits = (value: number) => String(value).padStart(2, '0')

/**
 * Horas do Sua vez no horário local, como no Paper: "18h40", "hoje 18h32",
 * "amanhã 14h32"; e o prazo do pedido em horas cheias para cima ("expira em 24 h" logo
 * depois de pedir), amarelo depois de 20 h.
 */
export function useApprovalClock() {
  const t = useTranslations('approvals')
  const format = useFormatter()
  const now = useNow({ updateInterval: 60_000 })

  const time = (iso: string) => {
    const date = new Date(iso)
    return t('time', {
      hour: twoDigits(date.getHours()),
      minute: twoDigits(date.getMinutes()),
    })
  }

  const day = (iso: string) => {
    const date = new Date(iso)
    const at = time(iso)
    if (isSameDay(date, now)) return t('day.today', { time: at })
    if (isSameDay(date, addDays(now, 1))) {
      return t('day.tomorrow', { time: at })
    }
    if (isSameDay(date, subDays(now, 1))) {
      return t('day.yesterday', { time: at })
    }
    const label = format.dateTime(date, { day: '2-digit', month: '2-digit' })
    return t('day.other', { date: label, time: at })
  }

  const expiry = (item: ApprovalItem) => {
    const left = Date.parse(item.expiresAt) - now.getTime()
    const hours = Math.max(1, Math.ceil(left / HOUR_MS))
    return {
      label: t('expiresIn', { hours }),
      warn: now.getTime() - Date.parse(item.createdAt) >= APPROVAL_WARN_MS,
      /** Quanto do prazo de 24 h já passou (0–100). */
      elapsed: Math.min(
        100,
        Math.max(
          0,
          ((now.getTime() - Date.parse(item.createdAt)) / APPROVAL_TTL_MS) *
            100,
        ),
      ),
    }
  }

  return { time, day, expiry }
}

/** Segundo termo que é subcomando (`push`, `run`, `test`), não flag nem arquivo. */
const SUBCOMMAND = /^[a-z][a-z0-9:-]*$/i

/**
 * O comando curto do pedido de permissão, como no Paper ("git push" de
 * `git push origin docs/dark-mode`): o primeiro trecho (antes de `&&`, `||`,
 * `;` ou `|`), o programa e, se houver, o subcomando.
 */
export function shortCommand(command: string) {
  const [first = ''] = command.split(/&&|\|\||;|\|/)
  const [program = '', sub] = first.trim().split(/\s+/)
  return sub && SUBCOMMAND.test(sub) ? `${program} ${sub}` : program
}

/**
 * O pedido de permissão que expirou e pausou o passo do plano (a API manda
 * `state: 'expired_blocking'` com a tarefa de cima); `null` em qualquer outro.
 */
export function blockingOf(item: ApprovalItem) {
  const { state, task, permission } = item
  return state === 'expired_blocking' && task && permission
    ? { task, permission }
    : null
}
