'use client'

import { useFormatter, useTranslations } from 'next-intl'

import { cn } from 'cn'
import { MoreHorizontalIcon, TriangleAlertIcon, XIcon } from 'lucide-react'

import { AgentFace } from '@/components/agent-face'
import { RANK_RING, RankBars } from '@/components/agent-rank'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item'
import { Progress } from '@/components/ui/progress'
import { Link } from '@/i18n/navigation'
import type { AgentCard, SpendingView, Team, TeamSquad } from '@/lib/api/types'
import { hireForSquadHref } from '@/lib/company/paths'
import { percentOf, toneOf, useMoney } from '@/lib/spending/limits-format'

const eyebrow =
  'font-mono text-2xs font-medium tracking-[0.14em] text-text-muted uppercase'

/**
 * Painel do squad (Paper "Painel · Squad"): "SQUAD · {EQUIPE}", nome, contagem
 * e quem criou; o líder (automático ou escolhido, com "Trocar"), MEMBROS com
 * função e situação, o LIMITE DO MÊS e, no rodapé, "Contratar para o squad" e
 * "Mover agente". Sem líder (Paper "Squad · Sem líder"): o aviso "Ninguém
 * neste squad pode liderar." com "Mover alguém para cá" e "Contratar quem
 * lidera". Membro só lê: sem "Trocar", menu dos membros nem rodapé.
 */
export function SquadPanel({
  team,
  squad,
  spending,
  canManage,
  onClose,
  onChangeLeader,
  onMoveAgent,
}: {
  team: Team
  squad: TeamSquad
  /** O squad nos Limites do mês; `undefined` enquanto carrega. */
  spending: SpendingView['squads'][number] | undefined
  canManage: boolean
  onClose: () => void
  onChangeLeader: (squadId: string) => void
  /**
   * Mover um agente: o id (menu do membro) ou `null` para escolher na janela;
   * com `targetSquadId`, para este squad ("Mover alguém para cá").
   */
  onMoveAgent: (agentId: string | null, targetSquadId?: string) => void
}) {
  const t = useTranslations('teams.panel')
  const format = useFormatter()
  const leader = squad.leader
  const leaderCard = squad.agents.find((agent) => agent.id === leader?.id)
  const members = squad.agents.filter((agent) => agent.id !== leader?.id)
  const working = squad.agents.filter((a) => a.status === 'working').length

  return (
    <aside
      aria-label={squad.name}
      className="flex shrink-0 flex-col border-t border-border bg-surface lg:w-panel lg:border-t-0 lg:border-l"
    >
      <div className="flex h-14 shrink-0 items-center border-b border-divider px-5">
        <p className={cn(eyebrow, 'flex-1')}>
          {t('eyebrow', { team: team.label })}
        </p>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={onClose}
          aria-label={t('close')}
          className="text-text-muted hover:text-text"
        >
          <XIcon aria-hidden="true" className="size-3.5" />
        </Button>
      </div>

      <div className="flex flex-1 flex-col gap-5 p-5">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-xl font-bold text-text">
            {squad.name}
          </h2>
          <p className="text-sm font-medium text-text-muted">
            {t(squad.createdByName ? 'meta' : 'metaUnknownCreator', {
              agents: squad.agents.length,
              working,
              by: squad.createdByName ?? '',
              date: format.dateTime(new Date(squad.createdAt), {
                day: '2-digit',
                month: '2-digit',
              }),
            })}
          </p>
        </div>

        {leader ? (
          <Item
            role="group"
            aria-label={leader.name}
            variant="muted"
            className="flex-nowrap gap-3 rounded-md bg-fill-1 px-3.5 py-3"
          >
            <ItemMedia>
              <AgentFace
                agentId={leader.id}
                name={leader.name}
                icon={
                  leaderCard
                    ? {
                        face: leaderCard.iconFace,
                        scheme: leaderCard.iconScheme,
                      }
                    : undefined
                }
                className={cn(
                  'size-10 ring-2 ring-offset-2 ring-offset-fill-1',
                  RANK_RING[leader.rank],
                )}
              />
            </ItemMedia>
            <ItemContent className="min-w-0 gap-0.5">
              <ItemTitle className="gap-1.5">
                <span className="font-display text-md leading-5 font-semibold text-text">
                  {leader.name}
                </span>
                <RankBars rank={leader.rank} withLabel className="text-2xs" />
              </ItemTitle>
              <ItemDescription className="text-xs font-medium text-text-muted">
                <LeaderLine squad={squad} canManage={canManage} />
              </ItemDescription>
            </ItemContent>
            {canManage ? (
              <ItemActions>
                <Button
                  variant="link"
                  size="inline"
                  onClick={() => onChangeLeader(squad.id)}
                >
                  {t('change')}
                </Button>
              </ItemActions>
            ) : null}
          </Item>
        ) : (
          <NoLeader
            squad={squad}
            canManage={canManage}
            onMoveHere={() => onMoveAgent(null, squad.id)}
          />
        )}

        <section
          aria-labelledby={`${squad.id}-members`}
          className="flex flex-col"
        >
          <h3 id={`${squad.id}-members`} className={cn(eyebrow, 'pb-1')}>
            {t('members')}
          </h3>
          {members.length === 0 ? (
            <p className="py-2.5 text-xs font-medium text-text-muted">
              {t('noMembers')}
            </p>
          ) : (
            <ItemGroup
              role="list"
              aria-labelledby={`${squad.id}-members`}
              className="gap-0"
            >
              {members.map((agent) => (
                <MemberRow
                  key={agent.id}
                  agent={agent}
                  canManage={canManage}
                  onMove={() => onMoveAgent(agent.id)}
                />
              ))}
            </ItemGroup>
          )}
        </section>

        {spending ? <SquadLimit squad={squad} spending={spending} /> : null}
      </div>

      {canManage ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-divider px-5 py-4">
          <Button asChild className="h-8 px-3.5 text-sm font-semibold">
            <Link href={hireForSquadHref(squad.id)}>
              {leader ? t('hire') : t('hireLeader')}
            </Link>
          </Button>
          <Button
            variant="outline"
            onClick={() => onMoveAgent(null)}
            className="h-8 bg-surface px-3 text-sm font-semibold text-text"
          >
            {t('move')}
          </Button>
        </div>
      ) : null}
    </aside>
  )
}

/** "Líder automático · …" ou "Líder escolhido por {pessoa}" (Membro: "· só Dono e Admin trocam"). */
function LeaderLine({
  squad,
  canManage,
}: {
  squad: TeamSquad
  canManage: boolean
}) {
  const t = useTranslations('teams.panel')
  if (squad.leaderMode === 'auto') {
    return canManage ? t('leaderAuto') : t('leaderAutoReadOnly')
  }
  const chosen = squad.leaderSetByName
    ? t('leaderManual', { person: squad.leaderSetByName })
    : t('leaderManualUnknown')
  return canManage ? chosen : t('readOnlyLeader', { leader: chosen })
}

/** Caixa de aviso do squad sem líder (Paper "Squad · Sem líder"). */
function NoLeader({
  squad,
  canManage,
  onMoveHere,
}: {
  squad: TeamSquad
  canManage: boolean
  onMoveHere: () => void
}) {
  const t = useTranslations('teams.panel')
  const format = useFormatter()
  const names = squad.agents.map((agent) => agent.name)
  return (
    <Alert className="gap-2.5 rounded-md border-0 bg-warn-bg p-3.5">
      <TriangleAlertIcon
        aria-hidden="true"
        className="size-[18px] text-warn-text"
      />
      <AlertTitle className="text-base font-semibold text-warn-text">
        {t('noLeaderTitle')}
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-2.5 text-sm font-medium text-text">
        <p>
          {t('noLeaderText', {
            count: names.length,
            names: format.list(names, { type: 'conjunction' }),
          })}
        </p>
        {canManage ? (
          <Button
            variant="outline"
            size="sm"
            onClick={onMoveHere}
            className="w-fit bg-surface text-xs text-text"
          >
            {t('moveHere')}
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}

/** Um membro: rosto, nome, "{função} · {situação}", rank e o menu "Mover para…". */
function MemberRow({
  agent,
  canManage,
  onMove,
}: {
  agent: AgentCard
  canManage: boolean
  onMove: () => void
}) {
  const t = useTranslations('teams.panel')
  const status = t(`status.${agent.status}`)
  return (
    <Item
      role="listitem"
      className="flex-nowrap gap-2.5 rounded-none border-0 border-b border-divider px-0 py-2.5"
    >
      <ItemMedia>
        <AgentFace
          agentId={agent.id}
          name={agent.name}
          icon={{ face: agent.iconFace, scheme: agent.iconScheme }}
        />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle className="text-sm font-semibold text-text">
          {agent.name}
        </ItemTitle>
        <ItemDescription className="text-xs font-medium text-text-muted">
          {agent.roleTitle
            ? t('memberLine', { role: agent.roleTitle, status })
            : status}
        </ItemDescription>
      </ItemContent>
      <RankBars rank={agent.rank} withLabel className="w-24" />
      {canManage ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t('memberActions', { name: agent.name })}
              className="text-text-muted hover:text-text"
            >
              <MoreHorizontalIcon aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onMove}>{t('moveTo')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </Item>
  )
}

/** "LIMITE DO MÊS · US$ 42 de 120", a barra e o aviso de 80/100%. */
function SquadLimit({
  squad,
  spending,
}: {
  squad: TeamSquad
  spending: SpendingView['squads'][number]
}) {
  const t = useTranslations('teams.panel')
  const money = useMoney()
  const limit = spending.limitUsd
  return (
    <section
      aria-labelledby={`${squad.id}-limit`}
      className="flex flex-col gap-2"
    >
      <div className="flex items-center">
        <h3 id={`${squad.id}-limit`} className={cn(eyebrow, 'flex-1')}>
          {t('limit')}
        </h3>
        <span className="text-sm font-semibold text-text">
          {limit === null
            ? t('limitSpent', { spent: money.amount(spending.spentUsd) })
            : t('limitOf', {
                spent: money.amount(spending.spentUsd),
                limit: money.amount(limit),
              })}
        </span>
      </div>
      {limit === null ? (
        <p className="text-xs font-medium text-text-muted">{t('noOwnLimit')}</p>
      ) : (
        <>
          <Progress
            value={Math.min(percentOf(spending.spentUsd, limit), 100)}
            aria-label={t('limitUsage', { squad: squad.name })}
            className={cn('h-1.5 bg-fill-2', toneOf(spending.state).bar)}
          />
          <p className="text-xs font-medium text-text-muted">
            {t('limitHint')}
          </p>
        </>
      )}
    </section>
  )
}
