'use client'

import { useId } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { LockIcon } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { AgentModel } from '@/lib/api/types'

/** Chip de modelo (Paper: 26px, mono 11, cantos xs, fill-1). */
const chip =
  'h-[26px] min-w-0 rounded-xs bg-fill-1 px-2 font-mono text-2xs font-normal text-text-muted'
/** O escolhido: fundo text e texto surface 600 (inverte com o tema). */
const chosen = 'bg-text font-semibold text-surface'

/**
 * Uma linha de "Modelos" (Paper: rótulo de 132px e os chips). Os três modelos
 * aparecem; acima do rank ficam travados com "{modelo} · {rank}" e nunca
 * somem. Dono e Admin trocam clicando (um `radio` por modelo livre); Membro
 * só vê.
 */
export function ModelRow({
  label,
  models,
  value,
  chipLabel,
  lockedName,
  canEdit,
  disabled,
  onChange,
}: {
  label: string
  models: AgentModel[]
  value: string
  /** Texto do chip ("haiku-5.5" ou "claude -p · haiku"). */
  chipLabel: (model: AgentModel) => string
  /** Nome no chip travado ("opus-5.5" ou "opus"). */
  lockedName: (model: AgentModel) => string
  canEdit: boolean
  disabled: boolean
  onChange: (modelId: string) => void
}) {
  const t = useTranslations('agentProfile.models')
  const ranks = useTranslations('hire.ranks')
  const free = models.filter((model) => !model.locked)
  const locked = models.filter((model) => model.locked)
  const labelId = useId()

  return (
    <div className="flex items-center gap-3 max-md:flex-col max-md:items-start max-md:gap-2">
      <p
        id={labelId}
        className="w-[132px] shrink-0 text-sm font-semibold text-text"
      >
        {label}
      </p>
      <div
        role="group"
        aria-labelledby={labelId}
        className="flex flex-wrap gap-1.5"
      >
        {canEdit ? (
          <ToggleGroup
            type="single"
            spacing={1.5}
            value={value}
            disabled={disabled}
            aria-labelledby={labelId}
            // desmarcar o escolhido (valor vazio) não troca nada
            onValueChange={(next) => {
              if (next && next !== value) onChange(next)
            }}
          >
            {free.map((model) => (
              <ToggleGroupItem
                key={model.id}
                value={model.id}
                className={cn(
                  chip,
                  'hover:bg-fill-2 hover:text-text data-[state=on]:bg-text data-[state=on]:font-semibold data-[state=on]:text-surface',
                )}
              >
                {chipLabel(model)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : (
          free.map((model) => (
            <Badge
              key={model.id}
              variant="muted"
              shape="tag"
              className={cn(chip, model.id === value && chosen)}
            >
              {chipLabel(model)}
            </Badge>
          ))
        )}
        {locked.map((model) => {
          const rank = ranks(model.minRank)
          const name = lockedName(model)
          return (
            <Badge
              key={model.id}
              variant="outline"
              shape="tag"
              role="img"
              aria-label={t('lockedLabel', { model: name, rank })}
              className={cn(
                chip,
                'gap-1 border-dashed border-border-hover bg-transparent',
              )}
            >
              <LockIcon aria-hidden="true" strokeWidth={1.2} />
              <span aria-hidden="true">
                {t('locked', { model: name, rank })}
              </span>
            </Badge>
          )
        })}
      </div>
    </div>
  )
}
