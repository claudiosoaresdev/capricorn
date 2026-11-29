'use client'

import { Fragment } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { AgentFace } from '@/components/agent-face'
import { Badge } from '@/components/ui/badge'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
} from '@/components/ui/item'
import type { SpendingView } from '@/lib/api/types'
import { useMoney } from '@/lib/spending/limits-format'

const KINDS = [
  { key: 'models', swatch: 'bg-text' },
  { key: 'claudeCli', swatch: 'bg-primary' },
  { key: 'media', swatch: 'bg-info' },
] as const

/**
 * Painel "Para onde foi" (Paper "Painel · Por tipo"): a barra empilhada,
 * Modelos, "claude -p · estimado" (a estimativa do login do terminal) e
 * Mídia, e "Quem mais gastou" com o rosto de 3 agentes.
 */
export function SpendingBreakdown({ view }: { view: SpendingView }) {
  const t = useTranslations('limits.breakdown')
  const money = useMoney()
  const total = KINDS.reduce((sum, { key }) => sum + view.byKind[key], 0)

  return (
    <aside
      aria-label={t('title')}
      className="flex shrink-0 flex-col border-t border-border bg-surface lg:w-panel lg:border-t-0"
    >
      <div className="flex h-14 shrink-0 items-center border-b border-divider px-5">
        <h2 className="font-display text-lg leading-lg font-bold text-text">
          {t('title')}
        </h2>
      </div>
      <div className="flex flex-col gap-5 p-5">
        {total > 0 ? (
          <div
            aria-hidden="true"
            className="flex h-3 shrink-0 gap-0.5 overflow-hidden rounded-full"
          >
            {KINDS.filter(({ key }) => view.byKind[key] > 0).map(
              ({ key, swatch }) => (
                <span
                  key={key}
                  className={swatch}
                  style={{ width: `${(view.byKind[key] / total) * 100}%` }}
                />
              ),
            )}
          </div>
        ) : null}

        <ItemGroup variant="outline">
          {KINDS.map(({ key, swatch }, index) => (
            <Fragment key={key}>
              {index > 0 ? <ItemSeparator className="bg-divider" /> : null}
              <Item role="listitem" className="items-start gap-2.5 p-3.5!">
                <ItemMedia className="mt-[5px] translate-y-0!">
                  <span
                    aria-hidden="true"
                    className={cn('size-2.5 rounded-[3px]', swatch)}
                  />
                </ItemMedia>
                <ItemContent className="gap-0.5">
                  <ItemTitle className="gap-1.5 text-base leading-base font-semibold text-text">
                    {t(key)}
                    {key === 'claudeCli' ? (
                      <Badge
                        variant="muted"
                        shape="tag"
                        className="py-px text-2xs leading-2xs"
                      >
                        {t('estimated')}
                      </Badge>
                    ) : null}
                  </ItemTitle>
                  <ItemDescription className="line-clamp-none text-xs leading-xs text-text-muted">
                    {t(`${key}Hint`)}
                  </ItemDescription>
                </ItemContent>
                <ItemActions className="font-mono text-sm leading-base font-semibold text-text">
                  {money.usd(view.byKind[key])}
                </ItemActions>
              </Item>
            </Fragment>
          ))}
        </ItemGroup>

        <div className="flex flex-col gap-2">
          <h3 className="text-2xs leading-2xs font-semibold tracking-caps text-text-muted uppercase">
            {t('top')}
          </h3>
          {view.topAgents.length === 0 ? (
            <p className="text-sm text-text-muted">{t('noTop')}</p>
          ) : (
            <ItemGroup className="gap-2">
              {view.topAgents.map((agent) => (
                <Item
                  key={agent.id}
                  role="listitem"
                  size="xs"
                  className="gap-2.5 p-0"
                >
                  <ItemMedia>
                    <AgentFace
                      agentId={agent.id}
                      name={agent.name}
                      icon={{ face: agent.iconFace, scheme: agent.iconScheme }}
                      className="size-6"
                    />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle className="text-sm leading-sm font-semibold text-text">
                      {agent.name}
                    </ItemTitle>
                  </ItemContent>
                  <ItemActions className="font-mono text-xs leading-xs text-text">
                    {money.usd(agent.spentUsd)}
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          )}
        </div>
      </div>
    </aside>
  )
}
