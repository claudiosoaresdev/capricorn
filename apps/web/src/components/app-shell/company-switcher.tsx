'use client'

import { useTranslations } from 'next-intl'

import { useSession } from '@/hooks/use-session'

/**
 * Empresa atual (Paper: "Capricorn Labs · 29 agentes"). Por enquanto só
 * mostra a primeira empresa ou "Conta pessoal"; trocar de empresa vem na W4b.
 */
export function CompanySwitcher() {
  const t = useTranslations('shell.company')
  const me = useSession().data
  const companies = me?.companies ?? []
  const current = companies[0]
  const initial = (current?.name ?? me?.user.name ?? '').charAt(0).toUpperCase()

  return (
    <div
      data-slot="company-switcher"
      aria-label={t('label')}
      role="group"
      className="flex items-center gap-3 rounded-md border border-border bg-surface px-3 py-2.5"
    >
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-sm bg-primary font-display text-sm font-bold text-on-primary"
      >
        {initial}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-base font-semibold text-text">
          {current?.name ?? t('personal')}
        </span>
        <span className="text-xs text-text-muted">
          {t('count', { count: companies.length })}
        </span>
      </span>
    </div>
  )
}
