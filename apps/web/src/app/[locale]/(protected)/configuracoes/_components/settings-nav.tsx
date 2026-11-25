'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { Link, usePathname } from '@/i18n/navigation'

const sections = [
  { href: '/configuracoes/perfil', key: 'profile' },
  { href: '/configuracoes/aparelhos', key: 'devices' },
  { href: '/configuracoes/seguranca', key: 'security' },
] as const

/** Navegação das Configurações: seção "CONTA" (Perfil, Aparelhos, Segurança). */
export function SettingsNav() {
  const t = useTranslations('settings')
  const pathname = usePathname()

  return (
    <nav
      aria-label={t('title')}
      className="flex shrink-0 flex-col gap-4 md:w-52"
    >
      <p className="font-display text-xl font-bold tracking-tight text-text">
        {t('title')}
      </p>
      <div className="flex flex-col gap-2">
        <p className="hidden font-mono text-2xs tracking-[0.12em] text-text-muted uppercase md:block">
          {t('section')}
        </p>
        <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-col md:overflow-visible md:p-0">
          {sections.map(({ href, key }) => {
            const active = pathname === href
            return (
              <li key={key} className="shrink-0">
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex h-9 items-center rounded-sm px-3 text-base whitespace-nowrap text-text outline-none hover:bg-tint-hover focus-visible:ring-2 focus-visible:ring-focus',
                    active && 'bg-tint-selected font-semibold',
                  )}
                >
                  {t(`nav.${key}`)}
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </nav>
  )
}
