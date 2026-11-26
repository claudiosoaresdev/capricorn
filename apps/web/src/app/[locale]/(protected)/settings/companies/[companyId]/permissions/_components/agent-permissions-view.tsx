'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { CheckIcon, InfoIcon } from 'lucide-react'

import type { Rank } from '@capricorn/authz'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  type AgentPermissionCell,
  agentPermissionMatrix,
} from '@/lib/company/agent-permissions'

import { SettingsHeader } from '../../../../_components/settings-header'

/** Cor de cada rank (tokens do Paper: recruta … lenda). */
const RANK_COLOR: Record<Rank, string> = {
  recruit: 'text-text-muted',
  operator: 'text-info',
  specialist: 'text-live-text',
  elite: 'text-primary',
  legend: 'text-text',
}
const MAX_LEVEL = 5

const matrix = agentPermissionMatrix()

function CellMark({ value }: { value: AgentPermissionCell }) {
  const t = useTranslations('company.permissions.cell')
  if (value === 'allow') {
    return (
      <CheckIcon aria-hidden="true" className="mx-auto size-4 text-live-text" />
    )
  }
  if (value === 'ask') {
    return (
      <Badge aria-hidden="true" variant="warn" shape="tag" className="py-0.5">
        {t('ask')}
      </Badge>
    )
  }
  return (
    <span aria-hidden="true" className="text-text-disabled">
      —
    </span>
  )
}

/**
 * Configurações › {empresa} › Permissões dos agentes (Paper AUTH-11): o
 * padrão de cada rank, de `@capricorn/authz`. Só leitura: não há API de
 * restrições por projeto nem de exceções, então nada se edita aqui.
 */
export function AgentPermissionsView() {
  const t = useTranslations('company.permissions')

  return (
    <section className="flex flex-col gap-6">
      <SettingsHeader title={t('title')} description={t('description')} />

      {/* aviso informativo: sem o `alert` padrão do Alert */}
      <Alert role="note" variant="info">
        <InfoIcon aria-hidden="true" />
        <AlertDescription>{t('readOnly')}</AlertDescription>
      </Alert>

      <Table variant="outline" className="min-w-[600px]">
        <TableCaption className="sr-only">{t('caption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead
              scope="col"
              className="sticky left-0 bg-fill-1 font-mono text-2xs font-medium tracking-[0.12em] uppercase"
            >
              {t('rank')}
            </TableHead>
            {matrix.actions.map((action) => (
              <TableHead key={action} scope="col" className="px-2 text-center">
                {t(`actions.${action}`)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {matrix.rows.map((row) => (
            <TableRow key={row.rank}>
              <TableHead
                scope="row"
                className="sticky left-0 bg-surface py-3 text-base text-text"
              >
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'font-mono text-xs tracking-[-0.1em]',
                      RANK_COLOR[row.rank],
                    )}
                  >
                    {'▮'.repeat(row.level)}
                    <span className="opacity-20">
                      {'▮'.repeat(MAX_LEVEL - row.level)}
                    </span>
                  </span>
                  {t(`ranks.${row.rank}`)}
                </span>
              </TableHead>
              {row.cells.map(({ action, value }) => (
                <TableCell
                  key={action}
                  aria-label={t(`cell.${value}`)}
                  className="px-2 text-center"
                >
                  <CellMark value={value} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  )
}
