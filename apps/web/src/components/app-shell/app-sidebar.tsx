'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { HomeIcon, SettingsIcon } from 'lucide-react'

import { CapricornLogo } from '@/components/auth/capricorn-logo'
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
    href: '/configuracoes/perfil',
    key: 'settings',
    icon: SettingsIcon,
    match: (path: string) => path.startsWith('/configuracoes'),
  },
] as const

/** Conteúdo da barra lateral: marca, empresa, navegação e a conta. */
export function AppSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('shell')
  const pathname = usePathname()

  return (
    <div className="flex h-full w-full flex-col gap-6 p-4">
      <div className="flex items-center gap-3 px-2 pt-1">
        <CapricornLogo className="h-6 w-7 shrink-0" />
        <span className="font-display text-base font-extrabold tracking-[0.04em] text-text">
          CAPRICORN
        </span>
      </div>

      <CompanySwitcher onNavigate={onNavigate} />

      <nav aria-label={t('nav.label')} className="flex-1">
        <ul className="flex flex-col gap-0.5">
          {items.map(({ href, key, icon: Icon, match }) => {
            const active = match(pathname)
            return (
              <li key={key}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex h-9 items-center gap-3 rounded-sm px-3 text-base text-text outline-none hover:bg-tint-hover focus-visible:ring-2 focus-visible:ring-focus',
                    active && 'bg-tint-selected font-semibold',
                  )}
                >
                  <Icon aria-hidden="true" className="size-4 text-text-muted" />
                  {t(`nav.${key}`)}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      <UserMenu onNavigate={onNavigate} />
    </div>
  )
}
