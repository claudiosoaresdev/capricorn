'use client'

import { useTranslations } from 'next-intl'

import { TextAlignStart, WorkflowIcon } from 'lucide-react'

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useCurrentProject } from '@/hooks/use-current-project'
import { usePlans } from '@/hooks/use-plans'
import { useTeams } from '@/hooks/use-teams'
import { Link, usePathname } from '@/i18n/navigation'

/**
 * Grupo "Neste projeto" da barra lateral (Paper "Grupo · Neste projeto"):
 * "Feed" leva ao feed do projeto; "Planos" leva ao chat da Capri com a aba
 * Plano (`?tab=plan`) e leva "{n} trabalhando" (ponto live) com os planos que
 * começaram e não acabaram (sem a Capri, não aparece). Sem projeto, o grupo
 * não aparece.
 */
export function ProjectNav({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('shell.nav')
  const pathname = usePathname()
  const { company } = useCurrentCompany()
  const companyId = company?.companyId
  const { project } = useCurrentProject()
  const capri = useTeams(companyId).data?.capri
  const plans = usePlans(companyId, project?.id).data ?? []

  if (!project) return null

  const working = plans.filter(
    (plan) =>
      plan.status === 'running' ||
      plan.status === 'paused' ||
      plan.status === 'no_credit',
  ).length
  const feedPath = `/projects/${project.id}/feed`
  const feedActive = pathname.startsWith(feedPath)
  const chatPath = capri ? `/projects/${project.id}/agents/${capri.id}` : null
  const active = chatPath !== null && pathname.startsWith(chatPath)

  return (
    <SidebarGroup className="px-0 pt-3 pb-0">
      <nav aria-label={t('project')} className="flex flex-col gap-0.5">
        <SidebarGroupLabel className="h-6 px-2 pt-1 text-xs font-semibold tracking-caps text-text-muted uppercase">
          {t('project')}
        </SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu className="gap-0.5">
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                variant="nav"
                isActive={feedActive}
                className="font-medium"
              >
                <Link
                  href={feedPath}
                  onClick={onNavigate}
                  aria-current={feedActive ? 'page' : undefined}
                >
                  <TextAlignStart aria-hidden="true" />
                  <span>{t('feed')}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            {chatPath ? (
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  variant="nav"
                  isActive={active}
                  className="font-medium"
                >
                  <Link
                    href={`${chatPath}?tab=plan`}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                  >
                    <WorkflowIcon aria-hidden="true" />
                    <span>{t('plans')}</span>
                    {working > 0 ? (
                      <span className="sr-only">
                        {` · ${t('plansWorking', { count: working })}`}
                      </span>
                    ) : null}
                  </Link>
                </SidebarMenuButton>
                {working > 0 ? (
                  <SidebarMenuBadge
                    aria-hidden="true"
                    className="gap-1 font-semibold text-live-text peer-hover/menu-button:text-live-text peer-data-active/menu-button:text-live-text"
                  >
                    <span className="size-1.5 shrink-0 rounded-full bg-live" />
                    <span>{t('plansWorking', { count: working })}</span>
                  </SidebarMenuBadge>
                ) : null}
              </SidebarMenuItem>
            ) : null}
          </SidebarMenu>
        </SidebarGroupContent>
      </nav>
    </SidebarGroup>
  )
}
