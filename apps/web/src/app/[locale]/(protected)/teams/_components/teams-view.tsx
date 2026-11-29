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

import { ChangeLeaderPanel } from './change-leader-panel'
import { MoveAgentPanel } from './move-agent-panel'
import { NewSquadSheet } from './new-squad-sheet'
import { NewTeamDialog } from './new-team-dialog'
import { OrgChart } from './org-chart'
import { SquadPanel } from './squad-panel'

/** O painel de ação aberto no lugar do painel do squad. */
type Action =
  | { kind: 'newTeam' }
  | { kind: 'newSquad'; teamId: string }
  | { kind: 'leader'; squadId: string }
  | {
      kind: 'move'
      /** Fixo pelo menu do membro; `null` = escolher no painel. */
      agentId: string | null
      /** O squad aberto quando o painel abriu. */
      fromSquadId: string
      /** "Mover alguém para cá". */
      targetSquadId?: string
    }

/**
 * Equipes e squads (Paper "Organograma · Padrão"): cabeçalho com a contagem
 * ("{n} agentes · {e} equipes · {s} squads"), o organograma e o painel do
 * squad escolhido em `?squad=<id>` (padrão: o primeiro). Dono e Admin veem
 * "Novo squad" e "Nova equipe"; Membro vê "Só Dono e Admin mudam equipes e
 * squads.". "Nova equipe", "Novo squad", "Trocar" (líder) e "Mover agente"
 * abrem o painel de ação no lugar do painel do squad.
 */
export function TeamsView() {
  const t = useTranslations('teams')
  const { company } = useCurrentCompany()
  const canManage = useCompanyPermissions(company)?.manageTeams ?? false
  const project = useCurrentProject().project
  const teams = useTeams(company?.companyId)
  const spending = useSpending(company?.companyId)
  const [squadParam, setSquadParam] = useQueryState('squad')
  /** O squad cujo painel foi fechado (escolher um squad abre de novo). */
  const [closedId, setClosedId] = useState<string | null>(null)
  const [action, setAction] = useState<Action | null>(null)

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
    setAction(null)
    setClosedId(null)
    void setSquadParam(squadId)
  }
  // as equipes só carregam com a empresa escolhida
  const companyId = company!.companyId
  const closeAction = () => setAction(null)
  const onNewTeam = () => setAction({ kind: 'newTeam' })
  const teamOfSquad = (squadId: string) =>
    entries.find((entry) => entry.squad.id === squadId)

  function actionPanel(current: Action) {
    switch (current.kind) {
      case 'newTeam':
        return (
          <NewTeamDialog
            companyId={companyId}
            teams={list}
            onClose={closeAction}
          />
        )
      case 'newSquad': {
        const team = list.find((item) => item.id === current.teamId)
        return team ? (
          <NewSquadSheet
            companyId={companyId}
            team={team}
            onClose={closeAction}
            onCreated={select}
          />
        ) : null
      }
      case 'leader': {
        const entry = teamOfSquad(current.squadId)
        return entry ? (
          <ChangeLeaderPanel
            companyId={companyId}
            squad={entry.squad}
            onClose={closeAction}
          />
        ) : null
      }
      case 'move': {
        const entry = teamOfSquad(current.targetSquadId ?? current.fromSquadId)
        return entry ? (
          <MoveAgentPanel
            companyId={companyId}
            team={entry.team}
            agentId={current.agentId}
            fromSquadId={current.fromSquadId}
            targetSquadId={current.targetSquadId}
            onClose={closeAction}
          />
        ) : null
      }
    }
  }
  const actionView = action ? actionPanel(action) : null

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
                  onClick={() =>
                    setAction({
                      kind: 'newSquad',
                      teamId: (selected?.team ?? list[0]!).id,
                    })
                  }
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

      {actionView ??
        (open ? (
          <SquadPanel
            key={open.squad.id}
            team={open.team}
            squad={open.squad}
            spending={spending.data?.squads.find(
              (squad) => squad.id === open.squad.id,
            )}
            canManage={canManage}
            onClose={() => setClosedId(open.squad.id)}
            onChangeLeader={(squadId) => setAction({ kind: 'leader', squadId })}
            onMoveAgent={(agentId, targetSquadId) =>
              setAction({
                kind: 'move',
                agentId,
                fromSquadId: open.squad.id,
                targetSquadId,
              })
            }
          />
        ) : null)}
    </div>
  )
}
