'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { useCurrentCompany } from '@/hooks/use-current-company'
import { Link, usePathname } from '@/i18n/navigation'
import { companyHref } from '@/lib/company/paths'

const accountSections = [
  { href: '/configuracoes/perfil', key: 'profile' },
  { href: '/configuracoes/aparelhos', key: 'devices' },
  { href: '/configuracoes/seguranca', key: 'security' },
] as const

type NavKey = (typeof accountSections)[number]['key'] | 'people' | 'permissions'

function NavLink({
  href,
  label,
  active,
}: {
  href: string
  label: string
  active: boolean
}) {
  return (
    <li className="shrink-0">
      <Link
        href={href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex h-9 items-center rounded-sm px-3 text-base whitespace-nowrap text-text outline-none hover:bg-tint-hover focus-visible:ring-2 focus-visible:ring-focus',
          active && 'bg-tint-selected font-semibold',
        )}
      >
        {label}
      </Link>
    </li>
  )
}

/**
 * Navegação das Configurações (Paper): "CONTA" (Perfil, Aparelhos,
 * Segurança) e a empresa em uso (Pessoas, Permissões dos agentes). Abaixo de
 * 1024px vira uma linha de abas.
 */
export function SettingsNav() {
  const t = useTranslations('settings')
  const pathname = usePathname()
  const { company } = useCurrentCompany()

  const link = (href: string, key: NavKey) => (
    <NavLink
      key={key}
      href={href}
      label={t(`nav.${key}`)}
      active={pathname === href}
    />
  )
  const heading =
    'hidden font-mono text-2xs tracking-[0.12em] text-text-muted uppercase md:block'

  return (
    <nav
      aria-label={t('title')}
      className="flex min-w-0 shrink-0 flex-col gap-4 md:w-52"
    >
      <p className="font-display text-xl font-bold tracking-tight text-text">
        {t('title')}
      </p>
      <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-col md:gap-6 md:overflow-visible md:p-0">
        <div className="flex gap-1 md:flex-col md:gap-2">
          <p className={heading}>{t('section')}</p>
          <ul className="flex gap-1 md:flex-col">
            {accountSections.map(({ href, key }) => link(href, key))}
          </ul>
        </div>
        {company ? (
          <div className="flex gap-1 md:flex-col md:gap-2">
            <p className={cn(heading, 'truncate')}>{company.name}</p>
            <ul className="flex gap-1 md:flex-col">
              {link(companyHref(company.companyId, 'pessoas'), 'people')}
              {link(
                companyHref(company.companyId, 'permissoes'),
                'permissions',
              )}
            </ul>
          </div>
        ) : null}
      </div>
    </nav>
  )
}
