'use client'

import { useTranslations } from 'next-intl'

import { HomeIcon, SettingsIcon } from 'lucide-react'

import { CapricornLogo } from '@/components/auth/capricorn-logo'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { Link, usePathname } from '@/i18n/navigation'

import { CompanySwitcher } from './company-switcher'
import { UserMenu } from './user-menu'

const items = [
  {
    href: '/',
    key: 'home',
    icon: HomeIcon,
    match: (path: string) => path === '/',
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
 * tint-hover, atual tint-selected) e a conta no rodapé. No celular o próprio
 * Sidebar vira gaveta; navegar fecha a gaveta.
 */
export function AppSidebar() {
  const t = useTranslations('shell')
  const pathname = usePathname()
  const { isMobile, setOpenMobile } = useSidebar()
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
                  return (
                    <SidebarMenuItem key={key}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        className="h-8 rounded-sm px-3 text-sm font-medium text-text hover:bg-tint-hover hover:text-text active:bg-tint-pressed data-active:bg-tint-selected data-active:font-semibold data-active:text-text [&_svg]:text-text-muted"
                      >
                        <Link
                          href={href}
                          onClick={closeMobile}
                          aria-current={active ? 'page' : undefined}
                        >
                          <Icon aria-hidden="true" />
                          <span>{t(`nav.${key}`)}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-4">
        <UserMenu onNavigate={closeMobile} />
      </SidebarFooter>
    </Sidebar>
  )
}
