'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import {
  GaugeIcon,
  HomeIcon,
  InboxIcon,
  NetworkIcon,
  SettingsIcon,
} from 'lucide-react'

import { CapricornLogo } from '@/components/auth/capricorn-logo'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { useApprovals } from '@/hooks/use-approvals'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { spendingAlert, useSpending } from '@/hooks/use-spending'
import { Link, usePathname } from '@/i18n/navigation'

import { CompanySwitcher } from './company-switcher'
import { CompanyTree } from './company-tree'
import { ProjectNav } from './project-nav'
import { ProjectSwitcher } from './project-switcher'
import { UserMenu } from './user-menu'

const items = [
  {
    href: '/',
    key: 'home',
    icon: HomeIcon,
    match: (path: string) => path === '/',
  },
  {
    href: '/approvals',
    key: 'approvals',
    icon: InboxIcon,
    match: (path: string) => path.startsWith('/approvals'),
  },
  {
    href: '/teams',
    key: 'teams',
    icon: NetworkIcon,
    match: (path: string) => path.startsWith('/teams'),
  },
  {
    href: '/limits',
    key: 'limits',
    icon: GaugeIcon,
    match: (path: string) => path.startsWith('/limits'),
  },
  {
    href: '/settings/profile',
    key: 'settings',
    icon: SettingsIcon,
    match: (path: string) => path.startsWith('/settings'),
  },
] as const

/**
 * Barra lateral (Paper "Menu lateral"): Sidebar do shadcn com fundo fill-1,
 * marca e empresa no topo, navegação (item 32, ícone 16 text-muted; mouse
 * tint-hover, atual tint-selected; "Equipes e squads" leva ao organograma), a
 * grupo "Neste projeto" ("Planos", com "{n} trabalhando", leva ao chat da
 * Capri na aba Plano), a árvore da empresa (equipe → squad → agente) e a
 * conta no rodapé. Logo abaixo
 * da empresa, o seletor de projeto; "Abrir pasta" chama `onOpenFolder` (a
 * janela "Abrir projeto"). "Sua vez" leva o número de pedidos pendentes (ponto
 * e número primary, como "1 sua vez" do Paper; some com 0). "Limites" leva o
 * aviso dos limites do mês: "Atenção" (algum em 80%) ou "Sem crédito" (algum
 * em 100%, ganha do 80%), como as etiquetas da tela. No celular o próprio
 * Sidebar vira gaveta; navegar fecha a gaveta.
 */
export function AppSidebar({
  onOpenFolder,
}: {
  /** Abre a janela "Abrir projeto". */
  onOpenFolder?: () => void
} = {}) {
  const t = useTranslations('shell')
  const pathname = usePathname()
  const { isMobile, setOpenMobile } = useSidebar()
  const { company } = useCurrentCompany()
  const pending = useApprovals(company?.companyId).data?.pendingCount ?? 0
  const limitsAlert = spendingAlert(useSpending(company?.companyId).data)
  const closeMobile = () => {
    if (isMobile) setOpenMobile(false)
  }

  return (
    <Sidebar mobileTitle={t('nav.label')}>
      <SidebarHeader className="gap-6 p-4 pb-2">
        <div className="flex items-center gap-3 px-2 pt-1">
          <CapricornLogo className="h-6 w-7 shrink-0" />
          <span className="font-display text-base font-extrabold tracking-[0.04em] text-text">
            CAPRICORN
          </span>
        </div>
        {/* empresa e projeto juntos (Paper: gap 4 entre os itens do menu) */}
        <div className="flex flex-col gap-1">
          <CompanySwitcher onNavigate={closeMobile} />
          <ProjectSwitcher
            onNavigate={closeMobile}
            onOpenFolder={() => {
              closeMobile()
              onOpenFolder?.()
            }}
          />
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2">
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label={t('nav.label')}>
              <SidebarMenu className="gap-0.5">
                {items.map(({ href, key, icon: Icon, match }) => {
                  const active = match(pathname)
                  const count = key === 'approvals' ? pending : 0
                  const alert = key === 'limits' ? limitsAlert : null
                  return (
                    <SidebarMenuItem key={key}>
                      <SidebarMenuButton
                        asChild
                        variant="nav"
                        isActive={active}
                        className="font-medium"
                      >
                        <Link
                          href={href}
                          onClick={closeMobile}
                          aria-current={active ? 'page' : undefined}
                        >
                          <Icon aria-hidden="true" />
                          <span>{t(`nav.${key}`)}</span>
                          {count > 0 ? (
                            <span className="sr-only">
                              {t('nav.pending', { count })}
                            </span>
                          ) : null}
                          {alert ? (
                            <span className="sr-only">
                              {` · ${t(`nav.limitsAlert.${alert}`)}`}
                            </span>
                          ) : null}
                        </Link>
                      </SidebarMenuButton>
                      {alert ? (
                        <SidebarMenuBadge
                          aria-hidden="true"
                          className={cn(
                            'top-1.5 h-auto rounded-xs px-1.5 py-px text-2xs leading-2xs font-semibold',
                            alert === 'warning'
                              ? 'bg-warn-bg text-warn-text peer-hover/menu-button:text-warn-text peer-data-active/menu-button:text-warn-text'
                              : 'bg-danger text-on-primary peer-hover/menu-button:text-on-primary peer-data-active/menu-button:text-on-primary',
                          )}
                        >
                          {t(`nav.limitsAlert.${alert}`)}
                        </SidebarMenuBadge>
                      ) : null}
                      {count > 0 ? (
                        <SidebarMenuBadge
                          aria-hidden="true"
                          className="gap-1 font-semibold text-primary-text peer-hover/menu-button:text-primary-text peer-data-active/menu-button:text-primary-text"
                        >
                          <span className="size-1.5 shrink-0 rounded-full bg-primary" />
                          <span>{count}</span>
                        </SidebarMenuBadge>
                      ) : null}
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
        <ProjectNav onNavigate={closeMobile} />
        <CompanyTree onNavigate={closeMobile} />
      </SidebarContent>

      <SidebarFooter className="p-4">
        <UserMenu onNavigate={closeMobile} />
      </SidebarFooter>
    </Sidebar>
  )
}
