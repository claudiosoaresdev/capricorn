'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { TriangleAlertIcon } from 'lucide-react'

import { AgentFace } from '@/components/agent-face'
import { RankBars } from '@/components/agent-rank'
import { RadioGroup } from '@/components/ui/radio-group'
import { useSetSquadLeader } from '@/hooks/use-team-mutations'
import type { TeamSquad } from '@/lib/api/types'
import { autoLeaderOf } from '@/lib/company/auto-leader'

import { ActionPanel, ChoiceOption, eyebrow, PanelNote } from './action-panel'

const AUTO = 'auto'

/**
 * "Trocar líder" (Paper "Trocar líder"), no lugar do painel do squad: "Quem
 * lidera?" com "Automático — Maior rank que pode liderar. Hoje: {nome}." ou
 * "OU ESCOLHER" um agente do squad (quem não lidera fica desligado: "{função}
 * · função não lidera"). Escolher um Recruta avisa que ele só lê o projeto.
 * "Definir líder" manda `{ mode: 'auto' }` ou `{ mode: 'manual', agentId }`.
 */
export function ChangeLeaderPanel({
  companyId,
  squad,
  onClose,
}: {
  companyId: string
  squad: TeamSquad
  onClose: () => void
}) {
  const t = useTranslations('teams.leaderPanel')
  const actions = useTranslations('teams.actions')
  const save = useSetSquadLeader(companyId, squad.id)
  const auto = autoLeaderOf(squad.agents)
  const [choice, setChoice] = useState(
    squad.leaderMode === 'manual' && squad.leader ? squad.leader.id : AUTO,
  )
  const picked = squad.agents.find((agent) => agent.id === choice)

  return (
    <ActionPanel
      label={t('eyebrow', { squad: squad.name })}
      eyebrowText={t('eyebrow', { squad: squad.name })}
      submitLabel={save.isPending ? actions('saving') : t('submit')}
      submitDisabled={save.isPending}
      error={save.isError ? save.error : undefined}
      onSubmit={() =>
        save.mutate(
          picked ? { mode: 'manual', agentId: picked.id } : { mode: 'auto' },
          { onSuccess: onClose },
        )
      }
      onClose={onClose}
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-xl font-bold text-text">
          {t('title')}
        </h2>
        <p className="text-sm font-medium text-text-muted">
          {t('description')}
        </p>
      </div>

      <RadioGroup
        aria-label={t('title')}
        value={choice}
        onValueChange={setChoice}
        className="gap-4"
      >
        <ChoiceOption value={AUTO}>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-base font-semibold text-text">
              {t('auto')}
            </span>
            <span className="text-xs font-medium text-text-muted">
              {auto ? t('autoHint', { name: auto.name }) : t('autoHintNone')}
            </span>
          </span>
        </ChoiceOption>

        <p className={cn(eyebrow, 'pt-1')}>{t('choose')}</p>

        <div className="flex flex-col gap-2">
          {squad.agents.map((agent) => {
            const disabled = !agent.canLeadSquad
            return (
              <ChoiceOption
                key={agent.id}
                value={agent.id}
                disabled={disabled}
                className="py-2.5"
              >
                <span
                  aria-hidden="true"
                  className={cn('flex', disabled && 'opacity-50')}
                >
                  <AgentFace
                    agentId={agent.id}
                    name={agent.name}
                    icon={{ face: agent.iconFace, scheme: agent.iconScheme }}
                  />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(
                      'text-sm font-semibold',
                      disabled ? 'text-text-disabled' : 'text-text',
                    )}
                  >
                    {agent.name}
                    {agent.id === squad.leader?.id ? (
                      <span className="font-medium text-text-muted">
                        {` ${t('current')}`}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={cn(
                      'text-xs font-medium',
                      disabled ? 'text-text-disabled' : 'text-text-muted',
                    )}
                  >
                    {disabled
                      ? agent.roleTitle
                        ? t('cannotLead', { role: agent.roleTitle })
                        : t('cannotLeadNoRole')
                      : agent.roleTitle}
                  </span>
                </span>
                <RankBars
                  rank={agent.rank}
                  withLabel
                  className={cn('w-24', disabled && 'text-text-disabled')}
                />
              </ChoiceOption>
            )
          })}
        </div>
      </RadioGroup>

      {picked?.rank === 'recruit' ? (
        <PanelNote
          tone="warn"
          icon={<TriangleAlertIcon aria-hidden="true" strokeWidth={1.4} />}
        >
          {t('recruit', { name: picked.name })}
        </PanelNote>
      ) : null}
    </ActionPanel>
  )
}
