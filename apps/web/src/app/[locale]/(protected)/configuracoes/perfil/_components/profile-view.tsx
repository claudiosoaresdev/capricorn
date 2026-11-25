'use client'

import { useTranslations } from 'next-intl'

import { SessionLoadError } from '@/components/session-load-error'
import { Skeleton } from '@/components/ui/skeleton'
import { useSession } from '@/hooks/use-session'

import { SettingsHeader } from '../../_components/settings-header'

/** Perfil só leitura: nome, e-mail (confirmado ou não) e empresas do `/me`. */
export function ProfileView() {
  const t = useTranslations('settings.profile')
  const session = useSession()
  const me = session.data

  return (
    <section className="flex flex-col gap-8">
      <SettingsHeader title={t('title')} description={t('description')} />

      {session.isError ? (
        <SessionLoadError onRetry={() => void session.refetch()} />
      ) : !me ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-12 w-full max-w-md" />
          <Skeleton className="h-12 w-full max-w-md" />
        </div>
      ) : (
        <>
          <dl className="flex max-w-xl flex-col divide-y divide-border rounded-md border border-border">
            <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-6">
              <dt className="w-24 shrink-0 text-sm font-semibold text-text-muted">
                {t('name')}
              </dt>
              <dd className="text-base text-text">{me.user.name}</dd>
            </div>
            <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-6">
              <dt className="w-24 shrink-0 text-sm font-semibold text-text-muted">
                {t('email')}
              </dt>
              <dd className="flex flex-wrap items-center gap-2 text-base break-all text-text">
                {me.user.email}
                <span
                  className={
                    me.user.emailVerified
                      ? 'rounded-xs bg-live-bg px-1.5 text-xs font-semibold text-live-text'
                      : 'rounded-xs bg-warn-bg px-1.5 text-xs font-semibold text-warn-text'
                  }
                >
                  {me.user.emailVerified ? t('verified') : t('notVerified')}
                </span>
              </dd>
            </div>
          </dl>

          <div className="flex max-w-xl flex-col gap-3">
            <h2 className="text-md font-semibold text-text">
              {t('companies')}
            </h2>
            {me.companies.length === 0 ? (
              <p className="text-base text-text-muted">{t('noCompanies')}</p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border">
                {me.companies.map((company) => (
                  <li
                    key={company.companyId}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="truncate text-base text-text">
                      {company.name}
                    </span>
                    <span className="shrink-0 text-sm text-text-muted">
                      {t(`roles.${company.role}`)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  )
}
