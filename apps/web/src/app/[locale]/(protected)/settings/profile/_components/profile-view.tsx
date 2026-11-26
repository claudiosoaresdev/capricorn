'use client'

import { Fragment } from 'react'
import { useTranslations } from 'next-intl'

import { SessionLoadError } from '@/components/session-load-error'
import { Badge } from '@/components/ui/badge'
import { Empty, EmptyDescription } from '@/components/ui/empty'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemSeparator,
  ItemTitle,
} from '@/components/ui/item'
import { Skeleton } from '@/components/ui/skeleton'
import { useSession } from '@/hooks/use-session'

import { SettingsHeader } from '../../_components/settings-header'

/** Linha "rótulo · valor": empilhada no celular, lado a lado a partir de `sm`. */
const FIELD_ROW =
  'flex-col items-stretch gap-1 sm:flex-row sm:items-center sm:gap-6'
const FIELD_LABEL = 'w-24 shrink-0 text-sm font-semibold text-text-muted'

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
          <ItemGroup variant="outline" className="max-w-xl">
            <Item role="listitem" className={FIELD_ROW}>
              <ItemTitle className={FIELD_LABEL}>{t('name')}</ItemTitle>
              <ItemContent className="text-base text-text">
                {me.user.name}
              </ItemContent>
            </Item>
            <ItemSeparator />
            <Item role="listitem" className={FIELD_ROW}>
              <ItemTitle className={FIELD_LABEL}>{t('email')}</ItemTitle>
              <ItemContent className="flex-row flex-wrap items-center gap-2 text-base break-all text-text">
                {me.user.email}
                <Badge
                  variant={me.user.emailVerified ? 'live' : 'warn'}
                  shape="tag"
                >
                  {me.user.emailVerified ? t('verified') : t('notVerified')}
                </Badge>
              </ItemContent>
            </Item>
          </ItemGroup>

          <div className="flex max-w-xl flex-col gap-3">
            <h2 className="text-md font-semibold text-text">
              {t('companies')}
            </h2>
            {me.companies.length === 0 ? (
              <Empty variant="inline">
                <EmptyDescription>{t('noCompanies')}</EmptyDescription>
              </Empty>
            ) : (
              <ItemGroup variant="outline">
                {me.companies.map((company, index) => (
                  <Fragment key={company.companyId}>
                    {index > 0 ? <ItemSeparator /> : null}
                    <Item
                      role="listitem"
                      className="flex-nowrap justify-between gap-3"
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
                  </Fragment>
                ))}
              </ItemGroup>
            )}
          </div>
        </>
      )}
    </section>
  )
}
