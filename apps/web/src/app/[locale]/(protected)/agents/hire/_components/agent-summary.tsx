'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { AgentFace } from '@/components/agent-face'
import { RankBadge } from '@/components/agent-rank'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemSeparator,
  ItemTitle,
} from '@/components/ui/item'
import type { HireDraw, HireRole } from '@/lib/api/types'

/** Anel do rosto (Paper: surface e a cor do Recruta em volta). */
const ringRecruit = {
  96: 'shadow-[0_0_0_3px_var(--color-surface),0_0_0_5px_var(--color-rank-recruta)]',
  56: 'shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-rank-recruta)]',
} as const

/** Rosto sorteado (ainda sem id: o sorteio diz qual dos 32). */
export function DrawnFace({
  draw,
  size,
  className,
}: {
  draw: HireDraw
  size: 24 | 56 | 96
  className?: string
}) {
  return (
    <AgentFace
      agentId={draw.name}
      name={draw.name}
      icon={{ face: draw.iconFace, scheme: draw.iconScheme }}
      className={cn(
        size === 96 && `size-24 ${ringRecruit[96]}`,
        size === 56 && `size-14 ${ringRecruit[56]}`,
        size === 24 && 'size-6',
        'shrink-0',
        className,
      )}
    />
  )
}

/** Linha "rótulo · valor" das listas de resumo do Paper. */
export function SummaryRow({
  label,
  children,
  mono = false,
}: {
  label: string
  children: ReactNode
  mono?: boolean
}) {
  return (
    <Item role="listitem" className="flex-nowrap gap-3">
      <ItemContent>
        <ItemTitle className="text-sm font-medium text-text-muted">
          {label}
        </ItemTitle>
      </ItemContent>
      <ItemActions
        className={
          mono
            ? 'font-mono text-xs text-text'
            : 'text-right text-sm font-semibold text-text'
        }
      >
        {children}
      </ItemActions>
    </Item>
  )
}

/**
 * Resumo de quem vai chegar (Paper "Resumo" e "Ficha"): rosto de 56px com o
 * anel do Recruta, nome, selo, função · setor e a lista Squad, Personalidade,
 * Pensa com e Skills.
 */
export function AgentSummary({
  draw,
  role,
  squad,
}: {
  draw: HireDraw
  role: HireRole
  squad: string
}) {
  const t = useTranslations('hire')
  const { tone, pace, stance } = draw.personality
  return (
    <>
      <div className="flex items-center gap-3.5">
        <DrawnFace draw={draw} size={56} />
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-xl font-bold text-text">
              {draw.name}
            </h2>
            <RankBadge rank="recruit" />
          </div>
          <p className="text-sm font-medium text-text-muted">
            {t('meet.subtitle', {
              role: role.title,
              sector: t(`sectors.${role.sector}`),
            })}
          </p>
        </div>
      </div>
      <ItemGroup variant="outline">
        <SummaryRow label={t('squad.summarySquad')}>{squad}</SummaryRow>
        <ItemSeparator />
        <SummaryRow label={t('squad.personality')}>
          {[tone, pace, stance].map((v) => t(`meet.values.${v}`)).join(' · ')}
        </SummaryRow>
        <ItemSeparator />
        <SummaryRow label={t('squad.model')} mono>
          {draw.modelId}
        </SummaryRow>
        <ItemSeparator />
        <SummaryRow label={t('squad.skills')}>
          {t('squad.skillsValue', { count: role.starterSkills.length })}
        </SummaryRow>
      </ItemGroup>
    </>
  )
}
