'use client'

import { useTranslations } from 'next-intl'

import { HomeIcon, InboxIcon, SettingsIcon } from 'lucide-react'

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
import { Link, usePathname } from '@/i18n/navigation'

import { CompanySwitcher } from './company-switcher'
import { CompanyTree } from './company-tree'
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
    href: '/settings/profile',
    key: 'settings',
    icon: SettingsIcon,
    match: (path: string) => path.startsWith('/settings'),
  },
] as const

/**
 * Barra lateral (Paper "Menu lateral"): Sidebar do shadcn com fundo fill-1,
 * marca e empresa no topo, navegação (item 32, ícone 16 text-muted; mouse
 * tint-hover, atual tint-selected), a árvore da empresa (equipe → squad →
 * agente) e a conta no rodapé. "Sua vez" leva o número de pedidos pendentes
 * (ponto e número primary, como "1 sua vez" do Paper; some com 0). No celular o próprio
 * Sidebar vira gaveta; navegar fecha a gaveta.
 */
export function AppSidebar() {
  const t = useTranslations('shell')
  const pathname = usePathname()
  const { isMobile, setOpenMobile } = useSidebar()
  const { company } = useCurrentCompany()
  const pending = useApprovals(company?.companyId).data?.pendingCount ?? 0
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
        <CompanySwitcher onNavigate={closeMobile} />
      </SidebarHeader>

      <SidebarContent className="px-2">
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label={t('nav.label')}>
              <SidebarMenu className="gap-0.5">
                {items.map(({ href, key, icon: Icon, match }) => {
                  const active = match(pathname)
                  const count = key === 'approvals' ? pending : 0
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
                        </Link>
                      </SidebarMenuButton>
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
        <CompanyTree onNavigate={closeMobile} />
      </SidebarContent>

      <SidebarFooter className="p-4">
        <UserMenu onNavigate={closeMobile} />
      </SidebarFooter>
    </Sidebar>
  )
}
