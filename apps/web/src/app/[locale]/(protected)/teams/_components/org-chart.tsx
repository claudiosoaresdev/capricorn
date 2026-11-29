'use client'

import type { CSSProperties } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { PlusIcon, TriangleAlertIcon } from 'lucide-react'

import { AgentFace } from '@/components/agent-face'
import { RANK_LEVEL, RankBars } from '@/components/agent-rank'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
import { Link } from '@/i18n/navigation'
import type { AgentCard, Team, TeamSquad } from '@/lib/api/types'

/** Cartões de 216 px com 12 de espaço: o centro de cada coluna fica a 228 px do outro. */
const COLUMN_STEP = 228
const MAX_COLUMNS = 3

/** "Squad Lançamentos" → "Lançamentos" (no cartão da equipe o "Squad" sobra). */
export const shortSquadName = (name: string) => name.replace(/^squad\s+/i, '')

const line = 'shrink-0 bg-border-hover max-sm:hidden'

/**
 * Organograma (Paper "Organograma · Padrão"): a Capri no topo ("Diretoria ·
 * fora das equipes"), linhas até as equipes e um cartão por equipe com os
 * squads (rosto e rank do líder, contagem). O squad escolhido fica marcado;
 * squad sem líder leva "⚠ sem líder". Dono e Admin veem o cartão tracejado
 * "Nova equipe". Sem equipes (Paper "Vazio"): "Por enquanto, só a Capri.",
 * "Criar primeira equipe" e "Pedir à Capri" (chat da Capri no projeto atual).
 */
export function OrgChart({
  capri,
  teams,
  selectedSquadId,
  canManage,
  askCapriHref,
  onSelectSquad,
  onNewTeam,
}: {
  capri: AgentCard | null
  teams: Team[]
  selectedSquadId: string | null
  canManage: boolean
  /** Chat da Capri no projeto atual; `null` sem Capri. */
  askCapriHref: string | null
  onSelectSquad: (squadId: string) => void
  onNewTeam: () => void
}) {
  const t = useTranslations('teams')

  if (teams.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 pt-7 pb-16 lg:pb-30">
        {capri ? <CapriCard capri={capri} /> : null}
        <Empty className="w-full max-w-[560px] flex-none gap-3 rounded-lg border-[1.5px] border-border-hover px-8 py-10">
          <EmptyHeader className="max-w-none gap-3">
            <EmptyTitle className="font-display text-2xl font-extrabold tracking-tight text-text">
              {t('empty.title')}
            </EmptyTitle>
            <EmptyDescription className="text-md font-medium text-text-muted">
              {t('empty.description')}
            </EmptyDescription>
          </EmptyHeader>
          {canManage || askCapriHref ? (
            <EmptyContent className="max-w-none flex-row justify-center gap-2 pt-2">
              {canManage ? (
                <Button
                  onClick={onNewTeam}
                  className="h-8 px-3.5 text-sm font-semibold"
                >
                  {t('empty.create')}
                </Button>
              ) : null}
              {askCapriHref ? (
                <Button
                  asChild
                  variant="outline"
                  className="h-8 bg-surface px-3 text-sm font-semibold text-text"
                >
                  <Link href={askCapriHref}>{t('empty.askCapri')}</Link>
                </Button>
              ) : null}
            </EmptyContent>
          ) : null}
        </Empty>
      </div>
    )
  }

  const cells = teams.length + (canManage ? 1 : 0)
  const columns = Math.min(MAX_COLUMNS, cells)

  return (
    <div className="flex flex-1 flex-col items-center overflow-x-auto px-6 pt-7 pb-6">
      {capri ? <CapriCard capri={capri} /> : null}
      <span aria-hidden="true" className={cn(line, 'h-5 w-0.5')} />
      {columns > 1 ? (
        <span
          aria-hidden="true"
          data-slot="org-branch"
          className={cn(line, 'h-0.5')}
          style={{ width: (columns - 1) * COLUMN_STEP + 2 }}
        />
      ) : null}
      <ul
        aria-label={t('chart')}
        className="grid w-full gap-3 sm:w-auto sm:grid-cols-[repeat(var(--columns),216px)]"
        style={{ '--columns': columns } as CSSProperties}
      >
        {teams.map((team, index) => (
          <li key={team.id} className="flex flex-col items-center">
            {index < columns ? (
              <span aria-hidden="true" className={cn(line, 'h-3.5 w-0.5')} />
            ) : null}
            <TeamCard
              team={team}
              selectedSquadId={selectedSquadId}
              onSelectSquad={onSelectSquad}
            />
          </li>
        ))}
        {canManage ? (
          <li className="flex flex-col items-center">
            {teams.length < columns ? (
              <span aria-hidden="true" className={cn(line, 'h-3.5 w-0.5')} />
            ) : null}
            <Button
              variant="ghost"
              onClick={onNewTeam}
              className="h-auto min-h-14 w-full flex-1 gap-2 rounded-md border-[1.5px] border-dashed border-border-hover p-3 text-sm font-semibold text-text-muted hover:bg-tint-hover hover:text-text"
            >
              <PlusIcon aria-hidden="true" className="size-3" />
              {t('newTeam')}
            </Button>
          </li>
        ) : null}
      </ul>
    </div>
  )
}

/** "Capri ▮▮▮▮▮ Lenda · Diretoria · fora das equipes" (Paper "Nó · Diretoria"). */
function CapriCard({ capri }: { capri: AgentCard }) {
  const t = useTranslations('teams')
  const ranks = useTranslations('hire.ranks')
  return (
    <Card
      role="group"
      aria-label={capri.name}
      className="w-[300px] max-w-full shrink-0 flex-row items-center gap-3 rounded-md border border-border bg-surface px-4 py-3 shadow-none ring-0"
    >
      <AgentFace
        agentId={capri.id}
        name={capri.name}
        icon={{ face: capri.iconFace, scheme: capri.iconScheme }}
        className="size-9"
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className="font-display text-md leading-5 font-semibold text-text">
            {capri.name}
          </span>
          <Badge className="h-[18px] gap-1 rounded-xs bg-text px-1.5 py-0 text-2xs font-semibold text-on-dark">
            <span aria-hidden="true" className="text-[8px] leading-[10px]">
              {'▮'.repeat(RANK_LEVEL[capri.rank])}
            </span>
            {ranks(capri.rank)}
          </Badge>
        </div>
        <span className="text-xs font-medium text-text-muted">
          {t('capriRole')}
        </span>
      </div>
    </Card>
  )
}

/** Cartão da equipe: quadradinho, nome, total de agentes e os squads. */
function TeamCard({
  team,
  selectedSquadId,
  onSelectSquad,
}: {
  team: Team
  selectedSquadId: string | null
  onSelectSquad: (squadId: string) => void
}) {
  const t = useTranslations('teams')
  const agents = team.squads.reduce((sum, s) => sum + s.agents.length, 0)
  return (
    <Card className="w-full gap-1 rounded-md border border-border bg-surface p-3 shadow-none ring-0">
      <div className="flex items-center gap-1.5 px-1 pb-1.5">
        <span aria-hidden="true" className="size-[7px] shrink-0 bg-text" />
        <span className="flex-1 truncate text-base leading-[18px] font-semibold text-text">
          {team.label}
        </span>
        <span className="font-mono text-2xs text-text-muted">{agents}</span>
      </div>
      <ul
        aria-label={t('teamSquads', { team: team.label })}
        className="flex flex-col gap-1"
      >
        {team.squads.map((squad) => (
          <li key={squad.id}>
            <SquadRow
              squad={squad}
              selected={squad.id === selectedSquadId}
              onSelect={() => onSelectSquad(squad.id)}
            />
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Linha do squad: nome curto, rosto e barras do líder (ou "⚠ sem líder") e contagem. */
function SquadRow({
  squad,
  selected,
  onSelect,
}: {
  squad: TeamSquad
  selected: boolean
  onSelect: () => void
}) {
  const t = useTranslations('teams')
  const leader = squad.leader
  const leaderCard = squad.agents.find((agent) => agent.id === leader?.id)
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-1.5 rounded-sm px-1 py-1.5 text-left text-xs font-medium text-text outline-none hover:bg-tint-hover focus-visible:ring-2 focus-visible:ring-focus',
        selected && 'font-semibold',
        selected &&
          (leader
            ? 'bg-tint-selected shadow-[inset_0_0_0_1.5px_var(--color-primary)] hover:bg-tint-selected'
            : 'bg-warn-bg shadow-[inset_0_0_0_1.5px_var(--color-warn)] hover:bg-warn-bg'),
      )}
    >
      <span className="flex-1 truncate">{shortSquadName(squad.name)}</span>
      {leader ? (
        <>
          <AgentFace
            agentId={leader.id}
            name={leader.name}
            icon={
              leaderCard
                ? { face: leaderCard.iconFace, scheme: leaderCard.iconScheme }
                : undefined
            }
            className="size-[18px]"
          />
          <RankBars rank={leader.rank} className="w-6" />
        </>
      ) : (
        <span className="inline-flex shrink-0 items-center gap-1 text-2xs leading-3 font-semibold text-warn-text">
          <TriangleAlertIcon aria-hidden="true" className="size-3" />
          {t('noLeader')}
        </span>
      )}
      <span className="w-3.5 shrink-0 text-right font-mono text-2xs font-normal text-text-muted">
        {squad.agents.length}
      </span>
    </button>
  )
}
