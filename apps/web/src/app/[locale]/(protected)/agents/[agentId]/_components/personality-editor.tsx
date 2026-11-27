'use client'

import { type FormEvent, useState } from 'react'
import { useTranslations } from 'next-intl'

import { InfoIcon } from 'lucide-react'

import { FormAlert } from '@/components/form-alert'
import { Alert, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useUpdateAgent } from '@/hooks/use-update-agent'
import {
  BLURB_MAX,
  PERSONALITY_AXES,
  type PersonalityAxis,
} from '@/lib/agents/personality'
import { errorMessageKey } from '@/lib/api/errors'
import type { AgentDetail, Personality } from '@/lib/api/types'

import { SidePanel } from './profile-ui'

/** Sem personalidade gravada, o editor começa do primeiro valor de cada eixo. */
const FIRST_VALUES: Omit<Personality, 'blurb'> = {
  tone: PERSONALITY_AXES.tone[0],
  pace: PERSONALITY_AXES.pace[0],
  stance: PERSONALITY_AXES.stance[0],
  reporting: PERSONALITY_AXES.reporting[0],
}

/**
 * "Personalidade · Editando" (Paper): os quatro eixos em segmentos, a frase
 * (1–160 caracteres) e "Salvar personalidade". Muda só a forma de falar e
 * reportar (spec 6.4).
 */
export function PersonalityEditor({
  companyId,
  agent,
  onClose,
}: {
  companyId: string
  agent: AgentDetail
  onClose: () => void
}) {
  const t = useTranslations('agentProfile.personality.editor')
  const axes = useTranslations('hire.meet.axes')
  const values = useTranslations('hire.meet.values')
  const common = useTranslations('common')
  const update = useUpdateAgent(companyId, agent.id)
  const [draft, setDraft] = useState<Personality>(
    agent.personality ?? { ...FIRST_VALUES, blurb: '' },
  )
  const blurb = draft.blurb.trim()

  const submit = (event: FormEvent) => {
    event.preventDefault()
    update.mutate({ personality: { ...draft, blurb } }, { onSuccess: onClose })
  }

  const segment = (axis: PersonalityAxis) => {
    const labelId = `personality-${axis}`
    return (
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p id={labelId} className="text-sm font-semibold text-text">
          {axes(axis)}
        </p>
        <ToggleGroup
          type="single"
          spacing={0.5}
          aria-labelledby={labelId}
          value={draft[axis]}
          // desmarcar o escolhido não deixa o eixo vazio
          onValueChange={(next) => {
            if (next) setDraft((current) => ({ ...current, [axis]: next }))
          }}
          className="w-full rounded-sm bg-fill-1 p-0.5"
        >
          {PERSONALITY_AXES[axis].map((value) => (
            <ToggleGroupItem
              key={value}
              value={value}
              className="h-[30px] flex-1 rounded-[5px] px-2 text-sm font-medium text-text-muted hover:bg-transparent hover:text-text data-[state=on]:bg-surface data-[state=on]:font-semibold data-[state=on]:text-text"
            >
              {values(value)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="contents">
      <SidePanel
        label={t('eyebrow')}
        aside={agent.name}
        actions={
          <>
            <Button
              type="submit"
              className="px-3.5 font-semibold"
              disabled={blurb === '' || update.isPending}
            >
              {update.isPending ? t('saving') : t('save')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="px-3 font-semibold"
              onClick={onClose}
            >
              {t('cancel')}
            </Button>
          </>
        }
      >
        {update.isError ? (
          <FormAlert>{common(errorMessageKey(update.error))}</FormAlert>
        ) : null}
        {segment('tone')}
        <div className="flex gap-3">
          {segment('pace')}
          {segment('stance')}
        </div>
        {segment('reporting')}
        <Field className="gap-1.5">
          <FieldLabel
            htmlFor="personality-blurb"
            className="text-sm font-semibold"
          >
            {t('blurb')}
          </FieldLabel>
          <Textarea
            id="personality-blurb"
            rows={2}
            maxLength={BLURB_MAX}
            className="text-base font-medium"
            value={draft.blurb}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                blurb: event.target.value,
              }))
            }
          />
          <FieldDescription className="text-xs font-medium text-text-muted">
            {t('blurbHint')}
          </FieldDescription>
        </Field>
        <Alert
          variant="info"
          className="flex items-center gap-2.5 rounded-md px-3.5 py-3"
        >
          <InfoIcon aria-hidden="true" strokeWidth={1.4} className="size-4" />
          <AlertTitle className="text-sm font-medium text-text">
            {t('onlyStyle')}
          </AlertTitle>
        </Alert>
      </SidePanel>
    </form>
  )
}
