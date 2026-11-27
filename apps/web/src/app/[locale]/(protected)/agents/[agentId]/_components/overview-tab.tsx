'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { FormAlert } from '@/components/form-alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useUpdateAgent } from '@/hooks/use-update-agent'
import { PERSONALITY_AXIS_KEYS } from '@/lib/agents/personality'
import { errorMessageKey } from '@/lib/api/errors'
import type { AgentDetail } from '@/lib/api/types'

import { ModelRow } from './model-chips'
import { Eyebrow } from './profile-ui'

/** Tarefas até a primeira nota (Recruta). */
const TASKS_FOR_GRADE = 10

/**
 * Aba "Visão geral" (Paper "Visão geral · Padrão" / "Recruta novo" /
 * "Membro"): a nota (sem valor até 10 tarefas), os modelos e a
 * personalidade, com "Editar" para Dono e Admin.
 */
export function OverviewTab({
  companyId,
  agent,
  editing,
  onEdit,
}: {
  companyId: string
  agent: AgentDetail
  editing: boolean
  onEdit: () => void
}) {
  return (
    <div className="flex flex-col gap-6">
      <GradeCard
        tasksDone={agent.tasksDone}
        recruit={agent.rank === 'recruit'}
      />
      <Models companyId={companyId} agent={agent} />
      <PersonalitySummary agent={agent} editing={editing} onEdit={onEdit} />
    </div>
  )
}

/**
 * "Rank e nota · sem nota": "—", o texto e os 10 traços das tarefas. O aviso
 * "Até lá fica Recruta…" só vale para quem ainda é Recruta.
 */
function GradeCard({
  tasksDone,
  recruit,
}: {
  tasksDone: number
  recruit: boolean
}) {
  const t = useTranslations('agentProfile.grade')
  const done = Math.min(tasksDone, TASKS_FOR_GRADE)
  return (
    <section className="flex flex-col gap-2.5 rounded-md bg-fill-1 p-4">
      <div className="flex items-baseline gap-2">
        <span className="font-display text-2xl leading-2xl font-extrabold text-text-disabled">
          —
        </span>
        <p className="flex-1 text-sm font-semibold text-text">{t('none')}</p>
        <span className="font-mono text-2xs text-text-muted">
          {t('progress', { count: tasksDone })}
        </span>
      </div>
      <div
        role="meter"
        aria-label={t('progressLabel')}
        aria-valuemin={0}
        aria-valuemax={TASKS_FOR_GRADE}
        aria-valuenow={done}
        className="flex gap-1"
      >
        {Array.from({ length: TASKS_FOR_GRADE }, (_, index) => (
          <span
            key={index}
            className={cn(
              'h-1.5 flex-1 rounded-[2px]',
              index < done ? 'bg-text' : 'bg-fill-2',
            )}
          />
        ))}
      </div>
      {recruit ? (
        <p className="text-xs font-medium text-text-muted">{t('note')}</p>
      ) : null}
    </section>
  )
}

/** "Pensa com" (o modelo da conversa) e "Trabalha com" (`claude -p`). */
function Models({
  companyId,
  agent,
}: {
  companyId: string
  agent: AgentDetail
}) {
  const t = useTranslations('agentProfile.models')
  const common = useTranslations('common')
  const update = useUpdateAgent(companyId, agent.id)
  return (
    <section className="flex flex-col gap-2.5">
      <Eyebrow>{t('eyebrow')}</Eyebrow>
      {update.isError ? (
        <FormAlert>{common(errorMessageKey(update.error))}</FormAlert>
      ) : null}
      <ModelRow
        label={t('think')}
        models={agent.models}
        value={agent.modelId}
        chipLabel={(model) => model.label}
        lockedName={(model) => model.label}
        canEdit={agent.canEdit}
        disabled={update.isPending}
        onChange={(modelId) => update.mutate({ modelId })}
      />
      <ModelRow
        label={t('work')}
        models={agent.models}
        value={agent.workModelId}
        chipLabel={(model) => t('workChip', { alias: model.cliAlias })}
        lockedName={(model) => model.cliAlias}
        canEdit={agent.canEdit}
        disabled={update.isPending}
        onChange={(workModelId) => update.mutate({ workModelId })}
      />
      <p className="text-xs font-medium text-text-muted md:pl-36">
        {agent.canEdit ? t('hint') : t('memberHint')}
      </p>
    </section>
  )
}

/** A frase (já vem entre aspas do sorteio) e os eixos em etiquetas ("tom direto"…). */
function PersonalitySummary({
  agent,
  editing,
  onEdit,
}: {
  agent: AgentDetail
  editing: boolean
  onEdit: () => void
}) {
  const t = useTranslations('agentProfile.personality')
  const values = useTranslations('hire.meet.values')
  const { personality } = agent

  let action
  if (editing) {
    action = (
      <span className="text-sm font-semibold text-primary-text">
        {t('editing')}
      </span>
    )
  } else if (agent.canEdit) {
    action = (
      <Button variant="link" size="inline" onClick={onEdit}>
        {t('edit')}
      </Button>
    )
  } else {
    action = (
      <span className="text-sm font-medium text-text-muted">
        {t('memberNote')}
      </span>
    )
  }

  return (
    <section
      className={cn(
        'flex flex-col gap-2.5',
        editing && '-mx-3.5 rounded-md bg-tint-selected p-3.5',
      )}
    >
      <div className="flex items-center">
        <Eyebrow className="flex-1">{t('eyebrow')}</Eyebrow>
        {action}
      </div>
      {personality ? (
        <>
          <p className="font-display text-lg leading-lg font-semibold text-text">
            {personality.blurb}
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {PERSONALITY_AXIS_KEYS.map((axis) => (
              <li key={axis}>
                <Badge
                  variant="outline"
                  shape="tag"
                  className="h-6 gap-1 border-border px-2 text-2xs"
                >
                  <span className="font-medium text-text-muted">
                    {t(`chips.${axis}`)}
                  </span>
                  <span className="font-semibold text-text">
                    {values(personality[axis])}
                  </span>
                </Badge>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm font-medium text-text-placeholder">{t('none')}</p>
      )}
    </section>
  )
}
