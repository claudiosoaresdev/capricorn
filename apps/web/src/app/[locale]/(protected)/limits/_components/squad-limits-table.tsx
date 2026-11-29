'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { Pencil } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { SpendingView } from '@/lib/api/types'
import { percentOf, toneOf, useMoney } from '@/lib/spending/limits-format'

type Squad = SpendingView['squads'][number]

/**
 * Tabela dos squads (Paper "Squads"): nome com a etiqueta do estado
 * ("Atenção" / "Sem crédito") e o setor, o uso (barra + %), "US$ {gasto} /
 * {limite}" e o lápis. Sem limite: "Sem limite" + **Definir** e "usa o
 * limite da empresa". Membro vê os mesmos números, sem botões.
 */
export function SquadLimitsTable({
  squads,
  canEdit,
  onEdit,
}: {
  squads: Squad[]
  canEdit: boolean
  onEdit: (squadId: string) => void
}) {
  const t = useTranslations('limits.squads')
  const sectors = useTranslations('hire.sectors')
  const money = useMoney()
  const head =
    'h-auto px-0 pr-3 pb-2.5 text-2xs leading-2xs font-semibold tracking-caps text-text-muted uppercase'

  return (
    <Table aria-label={t('label')} className="table-fixed">
      <TableHeader className="[&_tr]:border-divider">
        <TableRow className="hover:bg-transparent">
          <TableHead className={head}>
            {t('heading', { count: squads.length })}
          </TableHead>
          <TableHead className={cn(head, 'w-[140px] md:w-[232px]')}>
            {t('usage')}
          </TableHead>
          <TableHead className={cn(head, 'w-[132px] text-right')}>
            {t('spent')}
          </TableHead>
          <TableHead className={cn(head, 'w-7 pr-0')}>
            <span className="sr-only">{t('actions')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {squads.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell
              colSpan={4}
              className="px-0 py-3.5 text-sm text-text-muted"
            >
              {t('empty')}
            </TableCell>
          </TableRow>
        ) : null}
        {squads.map((squad) => {
          const exhausted = squad.state === 'exhausted'
          const tone = toneOf(squad.state)
          const sector = sectors(squad.sector)
          const percent =
            squad.limitUsd === null
              ? 0
              : percentOf(squad.spentUsd, squad.limitUsd)
          const cell = cn(
            'px-0 py-3.5 pr-3',
            exhausted && 'first:rounded-l-sm first:pl-3 last:rounded-r-sm',
          )
          return (
            <TableRow
              key={squad.id}
              className={cn(
                'border-divider hover:bg-transparent',
                exhausted && 'border-transparent bg-danger-bg',
              )}
            >
              <TableCell className={cn(cell, 'whitespace-normal')}>
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-base leading-base font-semibold text-text">
                      {squad.name}
                    </span>
                    {squad.state === 'warning' ? (
                      <Badge
                        variant="warn"
                        shape="tag"
                        className="py-px text-2xs leading-2xs"
                      >
                        {t('warning')}
                      </Badge>
                    ) : null}
                    {exhausted ? (
                      <Badge
                        shape="tag"
                        className="bg-danger py-px text-2xs leading-2xs font-semibold text-on-primary"
                      >
                        {t('exhausted')}
                      </Badge>
                    ) : null}
                  </div>
                  <span
                    className={cn(
                      'text-xs leading-xs',
                      exhausted ? 'text-danger-text' : 'text-text-muted',
                    )}
                  >
                    {squad.limitUsd === null
                      ? t('companyLimit', { sector })
                      : sector}
                  </span>
                </div>
              </TableCell>
              <TableCell className={cell}>
                {squad.limitUsd === null ? (
                  <div className="flex items-center gap-2 text-xs leading-xs">
                    <span className="flex-1 text-text-muted">
                      {canEdit ? t('noLimit') : t('noOwnLimit')}
                    </span>
                    {canEdit ? (
                      <Button
                        variant="link"
                        size="inline"
                        onClick={() => onEdit(squad.id)}
                        className="text-xs leading-xs"
                      >
                        {t('define')}
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <Progress
                      value={Math.min(percent, 100)}
                      aria-label={t('usageOf', { squad: squad.name })}
                      className={cn('h-1.5 flex-1 bg-fill-2', tone.bar)}
                    />
                    <span
                      className={cn(
                        'w-8 shrink-0 text-right font-mono text-2xs leading-2xs',
                        tone.text,
                      )}
                    >
                      {percent}%
                    </span>
                  </div>
                )}
              </TableCell>
              <TableCell
                className={cn(
                  cell,
                  'text-right font-mono text-xs leading-xs text-text',
                )}
              >
                {squad.limitUsd === null
                  ? money.usd(squad.spentUsd)
                  : t('spentOf', {
                      spent: money.usd(squad.spentUsd),
                      limit: money.amount(squad.limitUsd),
                    })}
              </TableCell>
              <TableCell className={cn(cell, 'pr-0')}>
                {canEdit && squad.limitUsd !== null ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('edit', { squad: squad.name })}
                    onClick={() => onEdit(squad.id)}
                    className={
                      exhausted ? 'text-danger-text' : 'text-text-muted'
                    }
                  >
                    <Pencil aria-hidden="true" strokeWidth={1.3} />
                  </Button>
                ) : (
                  <span aria-hidden="true" className="block size-7" />
                )}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
