'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { Badge } from '@/components/ui/badge'
import type { AgentRank } from '@/lib/api/types'

/** 1 (Recruta) a 5 (Lenda): quantas barras "▮" o rank tem. */
export const RANK_LEVEL: Record<AgentRank, number> = {
  recruit: 1,
  operator: 2,
  specialist: 3,
  elite: 4,
  legend: 5,
}

/** Cor do rank (tokens `--color-rank-*` do Paper). */
export const RANK_TEXT: Record<AgentRank, string> = {
  recruit: 'text-rank-recruta',
  operator: 'text-rank-operador',
  specialist: 'text-rank-especialista',
  elite: 'text-rank-elite',
  legend: 'text-rank-lenda',
}

/** Anel do rosto na cor do rank (Paper: 3px surface + 2px do rank). */
export const RANK_RING: Record<AgentRank, string> = {
  recruit: 'ring-rank-recruta',
  operator: 'ring-rank-operador',
  specialist: 'ring-rank-especialista',
  elite: 'ring-rank-elite',
  legend: 'ring-rank-lenda',
}

/**
 * Barras do rank (9/12, 600, na cor do rank). Sem `withLabel`, o nome do rank
 * fica só para leitor de tela.
 */
export function RankBars({
  rank,
  withLabel = false,
  className,
}: {
  rank: AgentRank
  withLabel?: boolean
  className?: string
}) {
  const t = useTranslations('hire.ranks')
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 font-sans text-xs font-semibold',
        RANK_TEXT[rank],
        className,
      )}
    >
      <span aria-hidden="true" className="text-[9px] leading-3">
        {'▮'.repeat(RANK_LEVEL[rank])}
      </span>
      <span className={withLabel ? undefined : 'sr-only'}>{t(rank)}</span>
    </span>
  )
}

/** Selo do rank (Paper: 22px, fill-2, barras na cor do rank e o nome). */
export function RankBadge({ rank }: { rank: AgentRank }) {
  const t = useTranslations('hire.ranks')
  return (
    <Badge
      variant="muted"
      shape="tag"
      className="h-[22px] gap-[5px] px-[7px] text-xs text-text"
    >
      <span
        aria-hidden="true"
        className={cn('text-[9px] leading-3', RANK_TEXT[rank])}
      >
        {'▮'.repeat(RANK_LEVEL[rank])}
      </span>
      {t(rank)}
    </Badge>
  )
}
