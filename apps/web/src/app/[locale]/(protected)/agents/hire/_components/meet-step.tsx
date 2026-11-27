'use client'

import { useTranslations } from 'next-intl'

import { RefreshCwIcon } from 'lucide-react'

import { RankBadge } from '@/components/agent-rank'
import { ApiErrorBanner } from '@/components/api-error-banner'
import { FormAlert } from '@/components/form-alert'
import { LoadError } from '@/components/load-error'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ItemGroup, ItemSeparator } from '@/components/ui/item'
import { Separator } from '@/components/ui/separator'
import { Spinner } from '@/components/ui/spinner'
import { errorCodeOf } from '@/lib/api/errors'
import type { HireDraw, HireRole, Personality } from '@/lib/api/types'

import { DrawnFace, SummaryRow } from './agent-summary'
import { Eyebrow, HireFrame, panelButton, StepHeading } from './hire-frame'

/** Os quatro eixos e os valores possíveis, na ordem do Paper. */
const AXES = {
  tone: ['direct', 'warm', 'formal', 'humorous'],
  pace: ['concise', 'detailed'],
  stance: ['cautious', 'bold'],
  reporting: ['bullets', 'narrative'],
} as const satisfies {
  [K in keyof Omit<Personality, 'blurb'>]: readonly Personality[K][]
}

/**
 * Passo 2 · Conhecer (Paper "Conhecer · Sorteio"): rosto, nome, selo
 * Recruta, a frase e os quatro eixos com o valor sorteado destacado. O
 * painel mostra como vai reportar e o que vem ao contratar. "Sortear de
 * novo" sorteia de novo com a mesma função; depois de um `name_taken` ele
 * fica em destaque, com a mensagem da API.
 */
export function MeetStep({
  role,
  draw,
  drawing,
  drawError,
  hireError,
  onRedraw,
  onBack,
  onContinue,
}: {
  role: HireRole
  draw: HireDraw | null
  drawing: boolean
  drawError: boolean
  /** Falha da contratação que trouxe de volta (409 `name_taken`). */
  hireError: unknown
  onRedraw: () => void
  onBack: () => void
  onContinue: () => void
}) {
  const t = useTranslations('hire')
  const sector = t(`sectors.${role.sector}`)
  // o nome sorteado já foi usado: só segue depois de sortear de novo
  const nameTaken = errorCodeOf(hireError) === 'name_taken'

  return (
    <HireFrame
      step={1}
      panel={{
        eyebrow: t('meet.preview'),
        children: draw ? <MeetPanel draw={draw} /> : null,
        actions: (
          <>
            <Button
              className={panelButton}
              disabled={!draw || drawing || nameTaken}
              onClick={onContinue}
            >
              {t('meet.continue')}
            </Button>
            <Button variant="outline" className={panelButton} onClick={onBack}>
              {t('meet.back')}
            </Button>
          </>
        ),
      }}
    >
      <StepHeading
        title={t('meet.title')}
        description={t('meet.description')}
      />
      {hireError ? <ApiErrorBanner error={hireError} /> : null}
      {draw && drawError ? (
        <FormAlert>{t('meet.redrawError')}</FormAlert>
      ) : null}
      {draw ? (
        <Card className="gap-0 rounded-lg py-0 ring-border">
          <div className="flex flex-wrap items-center gap-5 p-6">
            <DrawnFace draw={draw} size={96} />
            <div className="flex min-w-0 grow flex-col gap-1.5">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-3xl font-extrabold tracking-tight text-text">
                  {draw.name}
                </h2>
                <RankBadge rank="recruit" />
              </div>
              <p className="text-base font-medium text-text-muted">
                {t('meet.subtitle', { role: role.title, sector })}
              </p>
            </div>
            <Button
              variant={hireError ? 'default' : 'outline'}
              className={panelButton}
              disabled={drawing}
              onClick={onRedraw}
            >
              {drawing ? (
                <Spinner aria-hidden="true" role="presentation" />
              ) : (
                <RefreshCwIcon aria-hidden="true" className="size-3.5" />
              )}
              {t('meet.redraw')}
            </Button>
          </div>
          <Separator className="bg-divider" />
          <div className="flex flex-col gap-3 px-6 pt-5 pb-6">
            <Eyebrow>{t('meet.personality')}</Eyebrow>
            <p className="font-display text-xl font-semibold text-text">
              {draw.personality.blurb}
            </p>
            <dl className="flex flex-col gap-2 pt-1">
              {(Object.keys(AXES) as (keyof typeof AXES)[]).map((axis) => (
                <div key={axis} className="flex items-center gap-3">
                  <dt className="w-[132px] shrink-0 text-sm font-medium text-text-muted">
                    {t(`meet.axes.${axis}`)}
                  </dt>
                  <dd className="flex flex-wrap gap-1">
                    {AXES[axis].map((value) => {
                      const chosen = draw.personality[axis] === value
                      return (
                        <Badge
                          key={value}
                          variant="ghost"
                          shape="tag"
                          data-chosen={chosen || undefined}
                          aria-current={chosen || undefined}
                          className={
                            chosen
                              ? 'bg-text px-2 py-[3px] text-xs font-semibold text-on-dark hover:bg-text hover:text-on-dark'
                              : 'px-2 py-[3px] text-xs font-medium text-text-muted'
                          }
                        >
                          {t(`meet.values.${value}`)}
                        </Badge>
                      )
                    })}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="pt-1 text-xs font-medium text-text-muted">
              {t('meet.onlyStyle')}
            </p>
          </div>
        </Card>
      ) : drawError ? (
        <LoadError
          message={t('meet.drawError')}
          retryLabel={t('retry')}
          onRetry={onRedraw}
        />
      ) : (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-text-muted"
        >
          <Spinner aria-hidden="true" />
          {t('meet.drawing')}
        </p>
      )}
    </HireFrame>
  )
}

/** "Como {nome} vai reportar" (o `reportSample`) e "Ao contratar". */
function MeetPanel({ draw }: { draw: HireDraw }) {
  const t = useTranslations('hire.meet')
  return (
    <>
      <section className="flex flex-col gap-2">
        <Eyebrow>{t('report', { name: draw.name })}</Eyebrow>
        <Card className="gap-2 rounded-md bg-fill-1 p-3.5 ring-0">
          <div className="flex items-center gap-2">
            <DrawnFace draw={draw} size={24} />
            <span className="font-display text-base font-semibold text-text">
              {draw.name}
            </span>
            <span className="font-mono text-2xs text-text-muted">
              {t('example')}
            </span>
          </div>
          <p className="text-base leading-[22px] whitespace-pre-wrap text-text">
            {draw.reportSample}
          </p>
        </Card>
        <p className="text-xs font-medium text-text-muted">{t('reportHint')}</p>
      </section>
      <section className="flex flex-col">
        <Eyebrow className="pb-2">{t('onHire')}</Eyebrow>
        <ItemGroup className="gap-0 *:data-[slot=item]:px-0 *:data-[slot=item]:py-2.5 *:data-[slot=item-separator]:my-0 *:data-[slot=item-separator]:bg-divider">
          <SummaryRow label={t('rank')}>
            <span aria-hidden="true">▮ </span>
            {t('rankValue')}
          </SummaryRow>
          <ItemSeparator />
          <SummaryRow label={t('grade')}>{t('gradeValue')}</SummaryRow>
          <ItemSeparator />
          <SummaryRow label={t('model')} mono>
            {draw.modelId}
          </SummaryRow>
          <ItemSeparator />
          <SummaryRow label={t('face')}>{t('faceValue')}</SummaryRow>
        </ItemGroup>
      </section>
    </>
  )
}
