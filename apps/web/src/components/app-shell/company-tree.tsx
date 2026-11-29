'use client'

import { useTranslations } from 'next-intl'

import { ChevronRightIcon, PlusIcon } from 'lucide-react'

import { AgentFace } from '@/components/agent-face'
import { RankBars } from '@/components/agent-rank'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from '@/components/ui/sidebar'
import { useCompanyPermissions } from '@/hooks/use-company-permissions'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useTeams } from '@/hooks/use-teams'
import { Link } from '@/i18n/navigation'
import type { Team, TeamSquad } from '@/lib/api/types'
import { agentHref, squadHref } from '@/lib/company/paths'

/** Chevron 12px text-muted que gira ao abrir (Paper "Item · Equipe"). */
function Chevron() {
  return (
    <span className="flex size-4 shrink-0 items-center justify-center">
      <ChevronRightIcon
        aria-hidden="true"
        className="size-3! text-text-muted transition-transform group-data-[state=open]/node:rotate-90"
      />
    </span>
  )
}

/**
 * Grupo "Empresa" da barra lateral (Paper "Grupo · Equipes"): equipe → squad
 * → agente, com link para a ficha; o squad leva ao painel dele em "Equipes e
 * squads" e o chevron mostra os agentes. Dono e Admin veem o "+" de
 * "Contratar agente".
 */
export function CompanyTree({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('companyTree')
  const { company } = useCurrentCompany()
  const can = useCompanyPermissions(company)
  const teams = useTeams(company?.companyId)

  if (!company) return null

  return (
    <SidebarGroup className="px-0 pt-3 pb-0">
      <nav aria-label={t('label')} className="flex flex-col gap-0.5">
        <SidebarGroupLabel className="h-6 px-2 pt-1 text-xs font-semibold tracking-caps text-text-muted uppercase">
          {t('label')}
        </SidebarGroupLabel>
        {can?.hireAgent ? (
          <SidebarGroupAction
            asChild
            className="top-3 right-1 size-6 w-6 rounded-sm text-text-muted hover:bg-tint-hover hover:text-text"
          >
            <Link href="/agents/hire" onClick={onNavigate} title={t('hire')}>
              <PlusIcon aria-hidden="true" />
              <span className="sr-only">{t('hire')}</span>
            </Link>
          </SidebarGroupAction>
        ) : null}
        <SidebarGroupContent>
          {teams.isPending ? (
            <div role="status" aria-label={t('loading')}>
              <SidebarMenuSkeleton />
              <SidebarMenuSkeleton />
            </div>
          ) : teams.isError ? (
            <p className="px-2 py-1 text-xs text-text-muted">
              {t('loadError')}
            </p>
          ) : teams.data.teams.length === 0 ? (
            <p className="px-2 py-1 text-xs text-text-muted">{t('empty')}</p>
          ) : (
            <SidebarMenu className="gap-0.5">
              {teams.data.teams.map((team) => (
                <TeamNode key={team.id} team={team} onNavigate={onNavigate} />
              ))}
            </SidebarMenu>
          )}
        </SidebarGroupContent>
      </nav>
    </SidebarGroup>
  )
}

function TeamNode({
  team,
  onNavigate,
}: {
  team: Team
  onNavigate?: () => void
}) {
  const agents = team.squads.reduce((sum, s) => sum + s.agents.length, 0)
  return (
    <Collapsible asChild defaultOpen>
      <SidebarMenuItem className="group/node">
        <CollapsibleTrigger asChild>
          <SidebarMenuButton
            variant="nav"
            className="gap-2 px-2 text-base font-semibold"
          >
            <Chevron />
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-[2px] bg-text"
            />
            <span className="flex-1 truncate">{team.label}</span>
            <span className="w-6 shrink-0 text-right font-mono text-xs font-normal text-text-muted">
              {agents}
            </span>
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub className="mx-0 translate-x-0 gap-0.5 border-0 px-0 py-0.5">
            {team.squads.map((squad) => (
              <SquadNode key={squad.id} squad={squad} onNavigate={onNavigate} />
            ))}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  )
}

function SquadNode({
  squad,
  onNavigate,
}: {
  squad: TeamSquad
  onNavigate?: () => void
}) {
  const t = useTranslations('companyTree')
  return (
    <Collapsible asChild>
      <SidebarMenuSubItem className="group/node flex flex-col">
        <div className="flex h-8 items-center rounded-sm pl-6 hover:bg-tint-hover">
          <CollapsibleTrigger
            aria-label={t('toggleSquad', { squad: squad.name })}
            className="flex size-4 shrink-0 items-center justify-center rounded-xs outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <Chevron />
          </CollapsibleTrigger>
          <SidebarMenuSubButton
            asChild
            className="h-8 min-w-0 flex-1 translate-x-0 gap-2 rounded-sm pr-2 pl-2 text-base font-medium text-text hover:bg-transparent hover:text-text"
          >
            <Link href={squadHref(squad.id)} onClick={onNavigate}>
              <span className="flex-1 truncate text-left">{squad.name}</span>
              <span className="w-6 shrink-0 text-right font-mono text-xs text-text-muted">
                {squad.agents.length}
              </span>
            </Link>
          </SidebarMenuSubButton>
        </div>
        <CollapsibleContent>
          <ul className="flex flex-col gap-0.5 py-0.5">
            {squad.agents.map((agent) => (
              <li key={agent.id}>
                <SidebarMenuSubButton
                  asChild
                  className="h-8 translate-x-0 gap-2 rounded-sm pr-2 pl-10 text-base text-text hover:bg-tint-hover hover:text-text"
                >
                  <Link href={agentHref(agent.id)} onClick={onNavigate}>
                    <AgentFace
                      agentId={agent.id}
                      name={agent.name}
                      icon={{ face: agent.iconFace, scheme: agent.iconScheme }}
                      className="size-[18px]"
                    />
                    <span className="flex-1 truncate">{agent.name}</span>
                    <RankBars rank={agent.rank} />
                  </Link>
                </SidebarMenuSubButton>
              </li>
            ))}
          </ul>
        </CollapsibleContent>
      </SidebarMenuSubItem>
    </Collapsible>
  )
}
