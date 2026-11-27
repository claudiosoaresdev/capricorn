'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { AgentFace } from '@/components/agent-face'
import { RANK_RING } from '@/components/agent-rank'
import { Button } from '@/components/ui/button'
import { useTeams } from '@/hooks/use-teams'
import { Link } from '@/i18n/navigation'
import { PERSONALITY_AXIS_KEYS } from '@/lib/agents/personality'
import type { ApprovalItem } from '@/lib/api/types'
import { agentHref } from '@/lib/company/paths'

type Hire = NonNullable<ApprovalItem['hire']>

/**
 * Quem a Capri quer contratar (Paper "Contratar · Sua vez · Aguardando
 * aprovação"): rosto 56 com o anel de Recruta, nome 30/800, "{função} ·
 * {setor} · {squad}" 13/500, o motivo entre aspas (14/22 com fio à esquerda)
 * e a personalidade sorteada.
 */
export function HireApproval({ hire }: { hire: Hire }) {
  const t = useTranslations('approvals.card')
  const hireT = useTranslations('hire')
  const personality = PERSONALITY_AXIS_KEYS.map((axis) =>
    hireT(`meet.values.${hire.personality[axis]}`),
  ).join(' · ')

  return (
    <>
      <div className="flex items-center gap-3.5">
        <AgentFace
          agentId={hire.name}
          name={hire.name}
          icon={{ face: hire.iconFace, scheme: hire.iconScheme }}
          className={cn(
            'size-14 ring-2 ring-offset-2 ring-offset-surface',
            RANK_RING.recruit,
          )}
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="font-display text-2xl font-extrabold text-text">
            {hire.name}
          </h2>
          <p className="text-sm font-medium text-text-muted">
            {t('hireSubtitle', {
              role: hire.roleTitle,
              sector: hireT(`sectors.${hire.sector}`),
              squad: hire.squadName,
            })}
          </p>
        </div>
      </div>
      <blockquote className="border-l-2 border-border-hover pl-3 text-base leading-[22px] font-medium text-text">
        {t('quote', { text: hire.reason })}
      </blockquote>
      <div className="flex flex-col gap-1">
        <p className="font-mono text-2xs font-medium tracking-[0.14em] text-text-muted uppercase">
          {t('personality')}
        </p>
        <p className="text-base font-medium text-text">{personality}</p>
        <p className="text-sm font-medium text-text-muted">
          {hire.personality.blurb}
        </p>
      </div>
    </>
  )
}

/**
 * "Contratado": o link para a ficha do agente. A API não devolve o id de
 * quem foi contratado; ele vem da árvore da empresa (mesmo nome no squad).
 */
export function HiredLink({
  companyId,
  hire,
}: {
  companyId: string
  hire: Hire
}) {
  const t = useTranslations('approvals.states')
  const teams = useTeams(companyId)
  const agent = teams.data
    ?.flatMap((team) => team.squads)
    .filter((squad) => squad.name === hire.squadName)
    .flatMap((squad) => squad.agents)
    .find((candidate) => candidate.name === hire.name)
  if (!agent) return null
  return (
    <Button asChild variant="link" size="inline" className="self-start">
      <Link href={agentHref(agent.id)}>
        {t('seeProfile', { name: hire.name })}
      </Link>
    </Button>
  )
}
