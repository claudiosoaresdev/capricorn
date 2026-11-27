'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { Badge } from '@/components/ui/badge'

export const HIRE_STEPS = ['role', 'meet', 'squad'] as const
export type HireStep = (typeof HIRE_STEPS)[number]

/** Botão de ação do painel/rodapé do Paper: 32px, 13/600, respiro 14. */
export const panelButton = 'px-3.5 font-semibold'

/** Etiqueta de ferramenta/skill (Paper: 24px, mono 11, cantos xs). */
export const chip =
  'h-6 rounded-xs px-2 font-mono text-2xs font-normal text-text'

/** Rótulo mono 11px, caixa alta e espaçado (Paper "CATÁLOGO", "PRÉVIA"…). */
export function Eyebrow({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <p
      className={cn(
        'font-mono text-2xs font-medium tracking-[0.14em] text-text-muted uppercase',
        className,
      )}
    >
      {children}
    </p>
  )
}

/** Título e texto de abertura de cada passo (Paper: 30/800 e 15/500). */
export function StepHeading({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="font-display text-2xl font-extrabold tracking-tight text-text">
        {title}
      </h1>
      <p className="text-md font-medium text-text-muted">{description}</p>
    </div>
  )
}

/**
 * Passos "1 Função — 2 Conhecer — 3 Squad": o atual em text, os feitos em
 * live com "✓", os próximos com contorno. `current` 3 = todos feitos.
 */
function Steps({ current }: { current: number }) {
  const t = useTranslations('hire')
  return (
    <ol aria-label={t('stepsLabel')} className="flex items-center gap-1.5">
      {HIRE_STEPS.map((step, index) => {
        const label = t(`steps.${step}`)
        const done = index < current
        const isCurrent = index === current
        return (
          <li key={step} className="flex items-center gap-1.5">
            {index > 0 ? (
              <span
                aria-hidden="true"
                className="h-px w-4 shrink-0 bg-border"
              />
            ) : null}
            <Badge
              variant={done ? 'live' : isCurrent ? 'default' : 'outline'}
              shape="pill"
              aria-current={isCurrent ? 'step' : undefined}
              className={cn(
                'h-6 px-2.5 font-mono text-2xs',
                isCurrent && 'border-text bg-text font-semibold text-surface',
                !done && !isCurrent && 'font-medium text-text-muted',
              )}
            >
              {done ? (
                <>
                  <span aria-hidden="true">✓ {label}</span>
                  <span className="sr-only">{t('stepDone', { label })}</span>
                </>
              ) : (
                `${index + 1} ${label}`
              )}
            </Badge>
          </li>
        )
      })}
    </ol>
  )
}

type Panel = {
  /** Rótulo do topo do painel ("Função escolhida", "Prévia"…). */
  eyebrow: string
  children: ReactNode
  actions: ReactNode
}

/**
 * Moldura da contratação (Paper "Coluna · Contratar" + "Painel"): topo de
 * 56px com "Contratar agente · Empresa" e os passos, o conteúdo do passo e,
 * à direita, o painel de 440px com as ações no rodapé. Abaixo de `lg` o
 * painel desce para baixo do conteúdo.
 */
export function HireFrame({
  step,
  children,
  panel,
}: {
  /** Passo atual (0–2), 3 quando contratou; `null` esconde os passos. */
  step: number | null
  children: ReactNode
  panel?: Panel
}) {
  const t = useTranslations('hire')
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-divider px-6 py-2">
          <span className="font-display text-lg font-semibold text-text">
            {t('title')}
          </span>
          <span className="text-sm font-medium text-text-muted">
            {t('scope')}
          </span>
          <span className="grow" />
          {step === null ? null : <Steps current={step} />}
        </div>
        <div className="flex flex-1 flex-col gap-6 px-6 pt-7 pb-6">
          {children}
        </div>
      </section>
      {panel ? (
        <aside
          aria-label={panel.eyebrow}
          className="flex w-full shrink-0 flex-col border-t border-border bg-surface lg:w-panel lg:border-t-0 lg:border-l"
        >
          <div className="flex h-14 shrink-0 items-center border-b border-divider px-5">
            <Eyebrow>{panel.eyebrow}</Eyebrow>
          </div>
          <div className="flex flex-1 flex-col gap-5 p-5">{panel.children}</div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-divider px-5 py-4">
            {panel.actions}
          </div>
        </aside>
      ) : null}
    </div>
  )
}
