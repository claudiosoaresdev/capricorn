'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { CheckIcon } from 'lucide-react'

import { AgentFace } from '@/components/agent-face'
import { RankBars } from '@/components/agent-rank'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item'
import { useTeams } from '@/hooks/use-teams'
import { Link } from '@/i18n/navigation'
import type { HiredAgent, HireDraw, HireRole } from '@/lib/api/types'

import { AgentSummary } from './agent-summary'
import { Eyebrow, HireFrame, panelButton } from './hire-frame'

/**
 * Contratado (Paper "Contratado · Sucesso"): "{nome} chegou ao {squad} como
 * Recruta.", quem está no squad (o novo em destaque) e a ficha ao lado, com
 * "Conversar com {nome}" (chat no projeto atual; sem projeto, a ficha).
 */
export function HiredStep({
  companyId,
  role,
  draw,
  agent,
  squadName,
  chatHref,
  onAnother,
}: {
  companyId: string
  role: HireRole
  draw: HireDraw
  agent: HiredAgent
  squadName: string
  chatHref: string
  onAnother: () => void
}) {
  const t = useTranslations('hire')
  const teams = useTeams(companyId)
  const squad = teams.data?.teams
    .flatMap((team) => team.squads)
    .find((candidate) => candidate.id === agent.squadId)
  const leader = squad?.leader
  const squadLabel = leader
    ? t('squad.squadLeader', { squad: squadName, leader: leader.name })
    : squadName

  return (
    <HireFrame
      step={3}
      panel={{
        eyebrow: t('hired.panel'),
        children: (
          <>
            <AgentSummary draw={draw} role={role} squad={squadLabel} />
            <p className="text-xs font-medium text-text-muted">
              {t('hired.note')}
            </p>
          </>
        ),
        actions: (
          <>
            <Button className={panelButton} asChild>
              <Link href={chatHref}>
                {t('hired.chat', { name: agent.name })}
              </Link>
            </Button>
            <Button
              variant="outline"
              className={panelButton}
              onClick={onAnother}
            >
              {t('hired.another')}
            </Button>
          </>
        ),
      }}
    >
      <Item
        role="status"
        className="flex-nowrap gap-4 rounded-lg border-0 bg-live-bg p-5"
      >
        <ItemMedia className="size-9 rounded-full bg-live-text">
          <CheckIcon
            aria-hidden="true"
            className="size-[18px] text-surface"
            strokeWidth={2.4}
          />
        </ItemMedia>
        <ItemContent className="gap-0.5">
          <ItemTitle className="font-display text-xl font-bold text-text">
            <h1>{t('hired.title')}</h1>
          </ItemTitle>
          <ItemDescription className="text-base font-medium text-text">
            {t('hired.message', { name: agent.name, squad: squadName })}
          </ItemDescription>
        </ItemContent>
      </Item>
      {squad ? (
        <section className="flex flex-col">
          <Eyebrow className="pb-2.5">
            {t('hired.members', {
              squad: squad.name,
              count: squad.agents.length,
            })}
          </Eyebrow>
          <ItemGroup className="gap-0">
            {squad.agents.map((member) => {
              const isNew = member.id === agent.id
              const description = isNew
                ? [member.roleTitle, t('hired.gradeLater')]
                : [
                    member.roleTitle,
                    member.id === leader?.id && t('hired.leader'),
                  ]
              return (
                <Item
                  key={member.id}
                  role="listitem"
                  className={cn(
                    'flex-nowrap gap-3 rounded-none border-0 border-t border-t-divider px-0 py-3',
                    isNew && '-mx-2 bg-tint-selected px-2',
                  )}
                >
                  <ItemMedia>
                    <AgentFace
                      agentId={member.id}
                      name={member.name}
                      icon={{
                        face: member.iconFace,
                        scheme: member.iconScheme,
                      }}
                      className="size-8"
                    />
                  </ItemMedia>
                  <ItemContent className="gap-0">
                    <ItemTitle className="gap-1.5 font-display text-base font-semibold text-text">
                      {member.name}
                      {isNew ? (
                        <Badge
                          shape="tag"
                          className="h-[18px] px-[5px] text-[10px] leading-3 font-bold uppercase"
                        >
                          {t('hired.new')}
                        </Badge>
                      ) : null}
                    </ItemTitle>
                    <ItemDescription className="text-xs font-medium text-text-muted">
                      {description.filter(Boolean).join(' · ')}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions className="w-[116px] shrink-0">
                    <RankBars rank={member.rank} withLabel />
                  </ItemActions>
                </Item>
              )
            })}
          </ItemGroup>
        </section>
      ) : null}
    </HireFrame>
  )
}
