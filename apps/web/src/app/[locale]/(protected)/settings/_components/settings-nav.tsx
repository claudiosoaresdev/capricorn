'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { Link, usePathname } from '@/i18n/navigation'
import { companyHref } from '@/lib/company/paths'

const accountSections = [
  { href: '/settings/profile', key: 'profile' },
  { href: '/settings/devices', key: 'devices' },
  { href: '/settings/security', key: 'security' },
] as const

type NavKey = (typeof accountSections)[number]['key'] | 'people' | 'permissions'
type NavEntry = { href: string; key: NavKey }

/** Título de grupo do design: mono, 2xs, caixa alta. */
const GROUP_LABEL =
  'h-auto rounded-none px-0 font-mono text-2xs font-normal tracking-[0.12em] text-text-muted uppercase'

/** Linha do menu (Paper): 36px e texto 14 (o visual vem da variante `nav`). */
const NAV_ROW = 'h-9 py-0 text-base'

/**
 * Navegação das Configurações (Paper): "CONTA" (Perfil, Aparelhos,
 * Segurança) e a empresa em uso (Pessoas, Permissões dos agentes). Com
 * 1024px ou mais (md) é um menu do Sidebar do shadcn (precisa do
 * `SidebarProvider` do app shell); abaixo, vira uma linha de abas (`Tabs`).
 */
export function SettingsNav() {
  const t = useTranslations('settings')
  const pathname = usePathname()
  const { company } = useCurrentCompany()

  const companyEntries: NavEntry[] = company
    ? [
        { href: companyHref(company.companyId, 'people'), key: 'people' },
        {
          href: companyHref(company.companyId, 'permissions'),
          key: 'permissions',
        },
      ]
    : []
  const groups: {
    id: string
    label: string
    entries: NavEntry[]
    truncate?: boolean
  }[] = [{ id: 'account', label: t('section'), entries: [...accountSections] }]
  if (company) {
    groups.push({
      id: 'company',
      label: company.name,
      entries: companyEntries,
      truncate: true,
    })
  }
  const all = groups.flatMap((group) => group.entries)
  const activeKey = all.find((entry) => entry.href === pathname)?.key ?? ''

  return (
    <nav
      aria-label={t('title')}
      className="flex min-w-0 shrink-0 flex-col gap-4 md:w-52"
    >
      <p className="font-display text-xl font-bold tracking-tight text-text">
        {t('title')}
      </p>

      {/* computador: grupos com título, um item por linha */}
      <div
        data-testid="settings-nav-menu"
        className="hidden flex-col gap-6 md:flex"
      >
        {groups.map((group) => (
          <SidebarGroup key={group.id} className="gap-2 p-0">
            <SidebarGroupLabel
              className={cn(GROUP_LABEL, group.truncate && 'block truncate')}
            >
              {group.label}
            </SidebarGroupLabel>
            <SidebarMenu className="gap-1">
              {group.entries.map(({ href, key }) => {
                const active = key === activeKey
                return (
                  <SidebarMenuItem key={key}>
                    <SidebarMenuButton
                      asChild
                      variant="nav"
                      isActive={active}
                      className={cn(
                        NAV_ROW,
                        'whitespace-nowrap ring-focus active:bg-tint-hover',
                      )}
                    >
                      <Link
                        href={href}
                        aria-current={active ? 'page' : undefined}
                      >
                        {t(`nav.${key}`)}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </div>

      {/* celular/tablet: uma linha de abas com rolagem horizontal */}
      <Tabs
        data-testid="settings-nav-tabs"
        value={activeKey}
        className="md:hidden"
      >
        <TabsList
          variant="nav"
          className="-mx-1 flex overflow-x-auto px-1 pb-1"
        >
          {all.map(({ href, key }) => (
            <TabsTrigger
              key={key}
              value={key}
              asChild
              className={NAV_ROW}
              // são links de página: sem painel (aria-controls) nem type=button
              aria-controls={undefined}
              type={undefined}
            >
              <Link
                href={href}
                aria-current={key === activeKey ? 'page' : undefined}
              >
                {t(`nav.${key}`)}
              </Link>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
    </nav>
  )
}
