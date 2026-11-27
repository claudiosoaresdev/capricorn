'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import {
  nextPermissionLevel,
  PERMISSION_ACTIONS,
  type PermissionAction,
  type PermissionLevel,
  type ProjectPermissions,
} from '@capricorn/agents'

import { RANK_TEXT } from '@/components/agent-rank'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { AgentRank } from '@/lib/api/types'

type ProjectRank = keyof ProjectPermissions

/** Patentes da matriz (enum do banco) → rank da web, de Recruta a Lenda. */
const RANKS: { key: ProjectRank; rank: AgentRank; level: number }[] = [
  { key: 'RECRUIT', rank: 'recruit', level: 1 },
  { key: 'OPERATOR', rank: 'operator', level: 2 },
  { key: 'SPECIALIST', rank: 'specialist', level: 3 },
  { key: 'ELITE', rank: 'elite', level: 4 },
  { key: 'LEGEND', rank: 'legend', level: 5 },
]

/** ✓ live-text (pode), ! primary-text (pede Sua vez), — text-muted (não pode). */
const MARK: Record<PermissionLevel, { mark: string; color: string }> = {
  allow: { mark: '✓', color: 'text-live-text hover:text-live-text' },
  ask: { mark: '!', color: 'text-primary-text hover:text-primary-text' },
  deny: { mark: '—', color: 'text-text-muted hover:text-text-muted' },
}

/**
 * Passo 3 · Permissões (Paper "Os três passos" › 3): tabela rank × ação
 * (Ler, Editar, Rodar, Push), cabeçalho 12/16 600 text-muted; célula 40 × 26
 * em 12/600 que alterna ✓ → ! → — a cada clique (`nextPermissionLevel`);
 * legenda "✓ pode · ! pede sua vez · — não pode".
 */
export function PermissionsStep({
  permissions,
  onChange,
}: {
  permissions: ProjectPermissions
  onChange: (permissions: ProjectPermissions) => void
}) {
  const t = useTranslations('shell.openProject.permissions')
  const tRank = useTranslations('hire.ranks')

  const toggle = (rank: ProjectRank, action: PermissionAction) =>
    onChange({
      ...permissions,
      [rank]: {
        ...permissions[rank],
        [action]: nextPermissionLevel(permissions[rank][action]),
      },
    })

  return (
    <div className="flex flex-col gap-2.5">
      <h3 className="font-display text-lg font-semibold text-text">
        {t('title')}
      </h3>
      <Table className="text-xs">
        <TableCaption className="sr-only">{t('caption')}</TableCaption>
        <TableHeader className="[&_tr]:border-divider">
          <TableRow className="hover:bg-transparent">
            <TableHead className="h-auto px-0 pb-1.5">
              <span className="sr-only">{t('rank')}</span>
            </TableHead>
            {PERMISSION_ACTIONS.map((action) => (
              <TableHead
                key={action}
                scope="col"
                className="h-auto w-10 px-0 pb-1.5 text-center text-xs/4 font-semibold text-text-muted"
              >
                {t(`actions.${action}`)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {RANKS.map(({ key, rank, level }) => (
            <TableRow key={key} className="border-0 hover:bg-transparent">
              <TableHead
                scope="row"
                className={cn(
                  'h-[26px] px-0 py-0 text-xs font-semibold',
                  RANK_TEXT[rank],
                )}
              >
                <span aria-hidden="true" className="font-mono text-2xs">
                  {'▮'.repeat(level)}
                </span>{' '}
                {tRank(rank)}
              </TableHead>
              {PERMISSION_ACTIONS.map((action) => {
                const value = permissions[key][action]
                return (
                  <TableCell key={action} className="w-10 p-0 text-center">
                    <Button
                      type="button"
                      variant="ghost"
                      data-level={value}
                      aria-label={t('cell', {
                        rank: tRank(rank),
                        action: t(`actions.${action}`),
                        level: t(`levels.${value}`),
                      })}
                      onClick={() => toggle(key, action)}
                      className={cn(
                        'h-[26px] w-10 rounded-xs p-0 text-xs font-semibold hover:bg-tint-hover active:bg-tint-pressed focus-visible:border-transparent focus-visible:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-focus)] focus-visible:ring-0',
                        MARK[value].color,
                      )}
                    >
                      <span aria-hidden="true">{MARK[value].mark}</span>
                    </Button>
                  </TableCell>
                )
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="flex gap-2.5 border-t border-divider pt-1.5 text-xs text-text-muted">
        {(['allow', 'ask', 'deny'] as const).map((value) => (
          <span key={value}>
            <span
              aria-hidden="true"
              className={cn('font-bold', MARK[value].color)}
            >
              {MARK[value].mark}
            </span>{' '}
            {t(`levels.${value}`)}
          </span>
        ))}
      </p>
    </div>
  )
}
