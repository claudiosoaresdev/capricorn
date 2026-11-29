'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { Lock, PlusIcon } from 'lucide-react'
import { useQueryState } from 'nuqs'

import { LoadError } from '@/components/load-error'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useCompanyPermissions } from '@/hooks/use-company-permissions'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useCurrentProject } from '@/hooks/use-current-project'
import { useSpending } from '@/hooks/use-spending'
import { useTeams } from '@/hooks/use-teams'
import { agentChatHref } from '@/lib/company/paths'

import { OrgChart } from './org-chart'
import { SquadPanel } from './squad-panel'

const noop = () => {}

export type TeamsViewProps = {
  /** "Nova equipe" / "Criar primeira equipe" (janela da Task 5). */
  onNewTeam?: () => void
  /** "Novo squad" na equipe do squad aberto (ou na primeira). */
  onNewSquad?: (teamId: string) => void
  /** "Trocar" o líder do squad. */
  onChangeLeader?: (squadId: string) => void
  /** "Mover para…" de um membro, "Mover agente" (`null`) ou "Mover alguém para cá". */
  onMoveAgent?: (agentId: string | null, targetSquadId?: string) => void
}

/**
 * Equipes e squads (Paper "Organograma · Padrão"): cabeçalho com a contagem
 * ("{n} agentes · {e} equipes · {s} squads"), o organograma e o painel do
 * squad escolhido em `?squad=<id>` (padrão: o primeiro). Dono e Admin veem
 * "Novo squad" e "Nova equipe"; Membro vê "Só Dono e Admin mudam equipes e
 * squads.". As janelas de criar, trocar líder e mover chegam pelas props.
 */
export function TeamsView({
  onNewTeam = noop,
  onNewSquad = noop,
  onChangeLeader = noop,
  onMoveAgent = noop,
}: TeamsViewProps = {}) {
  const t = useTranslations('teams')
  const { company } = useCurrentCompany()
  const canManage = useCompanyPermissions(company)?.manageTeams ?? false
  const project = useCurrentProject().project
  const teams = useTeams(company?.companyId)
  const spending = useSpending(company?.companyId)
  const [squadParam, setSquadParam] = useQueryState('squad')
  /** O squad cujo painel foi fechado (escolher um squad abre de novo). */
  const [closedId, setClosedId] = useState<string | null>(null)

  if (teams.isError) {
    return (
      <div className="p-6">
        <LoadError
          message={t('loadError')}
          retryLabel={t('retry')}
          onRetry={() => void teams.refetch()}
        />
      </div>
    )
  }
  if (!teams.data) {
    return (
      <p
        role="status"
        className="flex items-center gap-2 p-6 text-sm text-text-muted"
      >
        <Spinner aria-hidden="true" />
        {t('loading')}
      </p>
    )
  }

  const { capri, teams: list } = teams.data
  const entries = list.flatMap((team) =>
    team.squads.map((squad) => ({ team, squad })),
  )
  const selected =
    entries.find((entry) => entry.squad.id === squadParam) ?? entries[0]
  const open = selected && selected.squad.id !== closedId ? selected : null
  const agents =
    (capri ? 1 : 0) +
    entries.reduce((sum, { squad }) => sum + squad.agents.length, 0)

  const select = (squadId: string) => {
    setClosedId(null)
    void setSquadParam(squadId)
  }

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <section className="flex min-w-0 flex-1 flex-col bg-surface">
        <div className="flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-divider px-6 py-2">
          <h1 className="font-display text-lg font-semibold text-text">
            {t('title')}
          </h1>
          <span className="text-sm font-medium text-text-muted">
            {list.length === 0
              ? t('summaryEmpty', { agents })
              : t('summary', {
                  agents,
                  teams: list.length,
                  squads: entries.length,
                })}
          </span>
          {canManage ? (
            <div className="ml-auto flex items-center gap-3">
              {list.length > 0 ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onNewSquad((selected?.team ?? list[0]!).id)}
                  className="gap-1.5 bg-surface text-xs text-text"
                >
                  <PlusIcon aria-hidden="true" className="size-3" />
                  {t('newSquad')}
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={onNewTeam}
                className="gap-1.5 bg-surface text-xs text-text"
              >
                <PlusIcon aria-hidden="true" className="size-3" />
                {t('newTeam')}
              </Button>
            </div>
          ) : (
            <Badge
              variant="muted"
              shape="pill"
              className="ml-auto h-7 gap-1.5 bg-fill-1 px-2.5 text-xs"
            >
              <Lock aria-hidden="true" strokeWidth={1.4} />
              {t('readOnly')}
            </Badge>
          )}
        </div>

        <OrgChart
          capri={capri}
          teams={list}
          selectedSquadId={open?.squad.id ?? null}
          canManage={canManage}
          askCapriHref={
            capri ? agentChatHref(capri.id, project?.id ?? null) : null
          }
          onSelectSquad={select}
          onNewTeam={onNewTeam}
        />
      </section>

      {open ? (
        <SquadPanel
          key={open.squad.id}
          team={open.team}
          squad={open.squad}
          spending={spending.data?.squads.find(
            (squad) => squad.id === open.squad.id,
          )}
          canManage={canManage}
          onClose={() => setClosedId(open.squad.id)}
          onChangeLeader={onChangeLeader}
          onMoveAgent={onMoveAgent}
        />
      ) : null}
    </div>
  )
}
