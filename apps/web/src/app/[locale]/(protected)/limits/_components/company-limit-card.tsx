'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import type { SpendingView } from '@/lib/api/types'
import {
  percentOf,
  toneOf,
  useMoney,
  useMonthName,
} from '@/lib/spending/limits-format'

/**
 * Cartão da empresa (Paper "Empresa"): "{empresa} · EMPRESA" e o uso, "US$
 * {gasto} de US$ {limite}", a barra com a marca do aviso em 80% e o rodapé
 * (quanto sobra e o aviso). Sem limite (Paper "Sem limite definido"): borda
 * tracejada, o gasto do mês e **Definir limite** para quem pode editar.
 */
export function CompanyLimitCard({
  view,
  canEdit,
  onEdit,
}: {
  view: SpendingView
  canEdit: boolean
  onEdit: () => void
}) {
  const t = useTranslations('limits.company')
  const money = useMoney()
  const monthName = useMonthName()
  const { company } = view
  const eyebrow = t('eyebrow', { name: company.name })
  const eyebrowClass =
    'text-2xs leading-2xs font-semibold tracking-caps text-text-muted uppercase'
  const amountClass =
    'font-display text-3xl leading-3xl font-bold tracking-tight text-text'

  if (company.limitUsd === null) {
    return (
      <Card
        role="region"
        aria-label={eyebrow}
        className="gap-3 rounded-lg border border-dashed border-border-hover bg-surface p-5 ring-0"
      >
        <p className={eyebrowClass}>{eyebrow}</p>
        <p className="flex items-baseline gap-2">
          <span className={amountClass}>{money.usd(company.spentUsd)}</span>
          <span className="text-md leading-md text-text-muted">
            {t('spentIn', { month: monthName(view.month.label) })}
          </span>
        </p>
        <div className="flex items-center gap-3 pt-1">
          <p className="flex-1 text-sm leading-base text-text-muted">
            {t('noLimit')}
          </p>
          {canEdit ? (
            <Button
              onClick={onEdit}
              className="h-8.5 px-3.5 text-sm font-semibold"
            >
              {t('define')}
            </Button>
          ) : null}
        </div>
      </Card>
    )
  }

  const limit = company.limitUsd
  const percent = percentOf(company.spentUsd, limit)
  const tone = toneOf(company.state)
  const left = money.usd(Math.max(0, limit - company.spentUsd))
  const squadStopped = view.squads.some((s) => s.state === 'exhausted')
  let footer: string
  if (company.state === 'exhausted') footer = t('leftOnly', { left })
  else if (company.state === 'warning' && company.averagePerDayUsd > 0) {
    footer = t('runsOut', {
      left,
      days: Math.ceil((limit - company.spentUsd) / company.averagePerDayUsd),
    })
  } else if (squadStopped) footer = t('leftForOthers', { left })
  else {
    footer = t('left', {
      left,
      average: money.usd(company.averagePerDayUsd),
    })
  }

  return (
    <Card
      role="region"
      aria-label={eyebrow}
      className="gap-3 rounded-lg border border-border bg-surface p-5 ring-0"
    >
      <div className="flex items-baseline gap-2.5">
        <p className={eyebrowClass}>{eyebrow}</p>
        <span
          className={cn('ml-auto font-mono text-2xs leading-2xs', tone.text)}
        >
          {percent}%
        </span>
      </div>
      <p className="flex items-baseline gap-2">
        <span className={amountClass}>{money.usd(company.spentUsd)}</span>
        <span className="text-md leading-md text-text-muted">
          {t('of', { limit: money.usd(limit) })}
        </span>
      </p>
      <div className="relative">
        <Progress
          value={Math.min(percent, 100)}
          aria-label={t('usage')}
          className={cn('h-2.5 bg-fill-2', tone.bar)}
        />
        <span
          aria-hidden="true"
          className="absolute -top-[3px] left-[80%] h-4 w-0.5 bg-warn"
        />
      </div>
      <div className="flex justify-between gap-3 text-xs leading-xs">
        <p className="text-text-muted">{footer}</p>
        <p
          className={cn(
            'font-semibold',
            company.state === 'exhausted'
              ? 'text-danger-text'
              : 'text-warn-text',
          )}
        >
          {company.state === 'exhausted'
            ? t('exhausted')
            : company.state === 'warning'
              ? t('passed')
              : t('warnAt')}
        </p>
      </div>
    </Card>
  )
}
