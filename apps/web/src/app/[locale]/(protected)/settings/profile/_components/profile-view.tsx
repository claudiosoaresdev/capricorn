'use client'

import { useTranslations } from 'next-intl'

import { SessionLoadError } from '@/components/session-load-error'
import { Badge } from '@/components/ui/badge'
import { Empty, EmptyDescription } from '@/components/ui/empty'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemTitle,
} from '@/components/ui/item'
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
                <Badge
                  className={
                    me.user.emailVerified
                      ? 'h-auto rounded-xs bg-live-bg px-1.5 py-0 font-semibold text-live-text'
                      : 'h-auto rounded-xs bg-warn-bg px-1.5 py-0 font-semibold text-warn-text'
                  }
                >
                  {me.user.emailVerified ? t('verified') : t('notVerified')}
                </Badge>
              </dd>
            </div>
          </dl>

          <div className="flex max-w-xl flex-col gap-3">
            <h2 className="text-md font-semibold text-text">
              {t('companies')}
            </h2>
            {me.companies.length === 0 ? (
              <Empty className="items-start p-0 text-left">
                <EmptyDescription className="text-base text-text-muted">
                  {t('noCompanies')}
                </EmptyDescription>
              </Empty>
            ) : (
              <ItemGroup className="gap-0 divide-y divide-border rounded-md border border-border">
                {me.companies.map((company) => (
                  <Item
                    key={company.companyId}
                    role="listitem"
                    className="flex-nowrap justify-between gap-3 rounded-none border-0 px-4 py-3"
                  >
                    <ItemContent className="min-w-0">
                      <ItemTitle className="block truncate text-base font-normal text-text">
                        {company.name}
                      </ItemTitle>
                    </ItemContent>
                    <ItemActions className="shrink-0 text-sm text-text-muted">
                      {t(`roles.${company.role}`)}
                    </ItemActions>
                  </Item>
                ))}
              </ItemGroup>
            )}
          </div>
        </>
      )}
    </section>
  )
}
