'use client'

import { Fragment } from 'react'
import { useNow, useTranslations } from 'next-intl'

import { toast } from 'sonner'

import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription } from '@/components/ui/empty'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemSeparator,
  ItemTitle,
} from '@/components/ui/item'
import { Skeleton } from '@/components/ui/skeleton'
import {
  useCreateInvite,
  useInvites,
  useRevokeInvite,
} from '@/hooks/use-company-people'
import { errorMessageKey } from '@/lib/api/errors'
import type { PendingInvite } from '@/lib/api/types'

const DAY_MS = 24 * 60 * 60_000

/**
 * "CONVITES PENDENTES · {n}" (Paper AUTH-10): e-mail, papel e validade, com
 * "Reenviar" (convite novo; o anterior deixa de valer) e "Revogar".
 */
export function PendingInvites({
  companyId,
  emailVerified,
}: {
  companyId: string
  /** Reenviar cria um convite novo: sem e-mail confirmado a API recusa. */
  emailVerified: boolean
}) {
  const t = useTranslations('company')
  const tCommon = useTranslations('common')
  const now = useNow({ updateInterval: 60_000 })
  const invites = useInvites(companyId)
  const resend = useCreateInvite(companyId)
  const revoke = useRevokeInvite(companyId)
  const list = invites.data ?? []

  const onResend = ({ email, role, projectIds }: PendingInvite) =>
    resend.mutate(
      { email, role, projectIds },
      {
        onSuccess: () => toast.success(t('invites.resent', { email })),
        onError: (error) => toast.error(tCommon(errorMessageKey(error))),
      },
    )
  const onRevoke = ({ inviteId, email }: PendingInvite) =>
    revoke.mutate(inviteId, {
      onSuccess: () => toast.success(t('invites.revoked', { email })),
      onError: (error) => toast.error(tCommon(errorMessageKey(error))),
    })

  const busy = (email: string, inviteId: string) =>
    (resend.isPending && resend.variables?.email === email) ||
    (revoke.isPending && revoke.variables === inviteId)

  return (
    <section aria-labelledby="pending-invites" className="flex flex-col gap-3">
      <h2
        id="pending-invites"
        className="font-mono text-2xs tracking-[0.12em] text-text-muted uppercase"
      >
        {t('invites.title', { count: list.length })}
      </h2>
      {invites.isPending ? (
        <div aria-busy="true">
          <span className="sr-only">{t('invites.loading')}</span>
          <Skeleton className="h-14 w-full" />
        </div>
      ) : invites.isError ? (
        <FormAlert>{t('invites.loadError')}</FormAlert>
      ) : list.length === 0 ? (
        <Empty className="items-start p-0 text-left">
          <EmptyDescription className="text-sm text-text-muted">
            {t('invites.empty')}
          </EmptyDescription>
        </Empty>
      ) : (
        <ItemGroup className="gap-0 rounded-md border border-border">
          {list.map((invite, index) => {
            const days = Math.max(
              0,
              Math.floor(
                (Date.parse(invite.expiresAt) - now.getTime()) / DAY_MS,
              ),
            )
            const pending = busy(invite.email, invite.inviteId)
            return (
              <Fragment key={invite.inviteId}>
                {index > 0 ? <ItemSeparator className="my-0" /> : null}
                <Item
                  role="listitem"
                  className="flex-col items-stretch gap-2 rounded-none border-0 px-4 py-3 @xl:flex-row @xl:items-center @xl:justify-between"
                >
                  <ItemContent className="min-w-0 gap-0.5">
                    <ItemTitle className="line-clamp-none text-base font-semibold break-all text-text">
                      {invite.email}
                    </ItemTitle>
                    <ItemDescription className="text-sm text-text-muted">
                      {t(`roles.${invite.role}`)} ·{' '}
                      {t('invites.expiresIn', { days })}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions className="shrink-0 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={pending || !emailVerified}
                      aria-label={t('invites.resendLabel', {
                        email: invite.email,
                      })}
                      onClick={() => onResend(invite)}
                      className="font-semibold"
                    >
                      {t('invites.resend')}
                    </Button>
                    <Button
                      variant="destructive-ghost"
                      size="sm"
                      disabled={pending}
                      aria-label={t('invites.revokeLabel', {
                        email: invite.email,
                      })}
                      onClick={() => onRevoke(invite)}
                    >
                      {t('invites.revoke')}
                    </Button>
                  </ItemActions>
                </Item>
              </Fragment>
            )
          })}
        </ItemGroup>
      )}
    </section>
  )
}
