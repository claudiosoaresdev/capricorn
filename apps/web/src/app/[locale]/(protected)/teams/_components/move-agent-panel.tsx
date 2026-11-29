'use client'

import { useId, useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { ClockIcon, InfoIcon } from 'lucide-react'

import { AgentFace } from '@/components/agent-face'
import { RANK_RING } from '@/components/agent-rank'
import { RadioGroup } from '@/components/ui/radio-group'
import { useMoveAgent } from '@/hooks/use-team-mutations'
import type { AgentCard, Team, TeamSquad } from '@/lib/api/types'

import { ActionPanel, ChoiceOption, eyebrow, PanelNote } from './action-panel'
import { shortSquadName } from './org-chart'

/** Um agente da equipe e o squad em que ele está hoje. */
type Located = { agent: AgentCard; squad: TeamSquad }

/**
 * "Mover agente" (Paper "Mover agente"), no lugar do painel do squad: o
 * agente ("{função} · hoje em {squad}") e "MOVER PARA · SQUADS DE {EQUIPE}"
 * só com os squads da mesma equipe (o atual desligado: "squad atual"). Com
 * `agentId` o agente é fixo (menu do membro); sem ele, "Quem mover" lista os
 * do squad aberto (`fromSquadId`) ou, com `targetSquadId` ("Mover alguém para
 * cá"), os dos outros squads, com o destino já marcado. Agente trabalhando:
 * "As tarefas em andamento terminam aqui; as novas vêm do {squad}." Líder do
 * squad atual: "{nome} lidera o {squad}. Lá o líder passa a ser o de maior
 * rank que pode liderar." (Paper 8b).
 */
export function MoveAgentPanel({
  companyId,
  team,
  agentId,
  fromSquadId,
  targetSquadId,
  onClose,
}: {
  companyId: string
  team: Team
  agentId: string | null
  fromSquadId: string | null
  targetSquadId?: string
  onClose: () => void
}) {
  const t = useTranslations('teams.movePanel')
  const actions = useTranslations('teams.actions')
  const move = useMoveAgent(companyId)
  const id = useId()

  const located: Located[] = team.squads.flatMap((squad) =>
    squad.agents.map((agent) => ({ agent, squad })),
  )
  const candidates = located.filter(({ agent, squad }) =>
    agentId !== null
      ? agent.id === agentId
      : targetSquadId !== undefined
        ? squad.id !== targetSquadId
        : squad.id === fromSquadId,
  )
  const [pickedId, setPickedId] = useState(candidates[0]?.agent.id)
  const [destId, setDestId] = useState(targetSquadId)
  const current = candidates.find(({ agent }) => agent.id === pickedId)
  const others = team.squads.filter((squad) => squad.id !== current?.squad.id)
  const dest = others.find((squad) => squad.id === destId) ?? others[0]

  const roleLine = ({ agent, squad }: Located) => {
    const squadName = shortSquadName(squad.name)
    return agent.roleTitle
      ? t('agentLine', { role: agent.roleTitle, squad: squadName })
      : t('agentLineNoRole', { squad: squadName })
  }

  return (
    <ActionPanel
      label={t('eyebrow')}
      eyebrowText={t('eyebrow')}
      submitLabel={
        move.isPending
          ? actions('saving')
          : current
            ? t('submit', { name: current.agent.name })
            : t('submitEmpty')
      }
      submitDisabled={!current || !dest || move.isPending}
      error={move.isError ? move.error : undefined}
      onSubmit={() => {
        if (current && dest) {
          move.mutate(
            { agentId: current.agent.id, squadId: dest.id },
            { onSuccess: onClose },
          )
        }
      }}
      onClose={onClose}
    >
      {current ? (
        <div className="flex items-center gap-3">
          <AgentFace
            agentId={current.agent.id}
            name={current.agent.name}
            icon={{
              face: current.agent.iconFace,
              scheme: current.agent.iconScheme,
            }}
            className={cn(
              'size-11 ring-2 ring-offset-2 ring-offset-surface',
              RANK_RING[current.agent.rank],
            )}
          />
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="font-display text-lg font-semibold text-text">
              {current.agent.name}
            </h2>
            <p className="text-sm font-medium text-text-muted">
              {roleLine(current)}
            </p>
          </div>
        </div>
      ) : (
        <p className="text-sm font-medium text-text-muted">{t('noAgents')}</p>
      )}

      {candidates.length > 1 ? (
        <>
          <p id={`${id}-who`} className={cn(eyebrow, 'pt-1')}>
            {t('who')}
          </p>
          <RadioGroup
            aria-labelledby={`${id}-who`}
            value={pickedId}
            onValueChange={setPickedId}
            className="gap-2"
          >
            {candidates.map((entry) => (
              <ChoiceOption
                key={entry.agent.id}
                value={entry.agent.id}
                className="py-2.5"
              >
                <span aria-hidden="true" className="flex">
                  <AgentFace
                    agentId={entry.agent.id}
                    name={entry.agent.name}
                    icon={{
                      face: entry.agent.iconFace,
                      scheme: entry.agent.iconScheme,
                    }}
                  />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold text-text">
                    {entry.agent.name}
                  </span>
                  <span className="text-xs font-medium text-text-muted">
                    {roleLine(entry)}
                  </span>
                </span>
              </ChoiceOption>
            ))}
          </RadioGroup>
        </>
      ) : null}

      <p id={`${id}-dest`} className={cn(eyebrow, 'pt-1')}>
        {t('destination', { team: team.label })}
      </p>
      <RadioGroup
        aria-labelledby={`${id}-dest`}
        value={dest?.id ?? ''}
        onValueChange={setDestId}
        className="gap-2"
      >
        {team.squads.map((squad) => {
          const disabled = squad.id === current?.squad.id
          const count = squad.agents.length
          return (
            <ChoiceOption key={squad.id} value={squad.id} disabled={disabled}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span
                  className={cn(
                    'text-base font-semibold',
                    disabled ? 'text-text-disabled' : 'text-text',
                  )}
                >
                  {squad.name}
                </span>
                <span
                  className={cn(
                    'text-xs font-medium',
                    disabled ? 'text-text-disabled' : 'text-text-muted',
                  )}
                >
                  {disabled
                    ? t('current')
                    : squad.leader
                      ? t('destLeader', { leader: squad.leader.name, count })
                      : t('destNoLeader', { count })}
                </span>
              </span>
            </ChoiceOption>
          )
        })}
      </RadioGroup>

      <p className="text-xs font-medium text-text-muted">{t('rule')}</p>

      {current && dest && current.squad.leader?.id === current.agent.id ? (
        // Paper 8b: quem sai é o líder do squad atual
        <PanelNote icon={<InfoIcon aria-hidden="true" strokeWidth={1.4} />}>
          {t('leaderLeaves', {
            name: current.agent.name,
            squad: shortSquadName(current.squad.name),
          })}
        </PanelNote>
      ) : null}

      {current?.agent.status === 'working' && dest ? (
        <PanelNote icon={<ClockIcon aria-hidden="true" strokeWidth={1.4} />}>
          {t('working', {
            name: current.agent.name,
            // uma execução por agente por vez (regra do builder)
            count: 1,
            squad: shortSquadName(dest.name),
          })}
        </PanelNote>
      ) : null}
    </ActionPanel>
  )
}
