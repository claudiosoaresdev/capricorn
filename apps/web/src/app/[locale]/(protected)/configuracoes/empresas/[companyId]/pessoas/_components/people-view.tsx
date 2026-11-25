'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs'
import { toast } from 'sonner'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { SessionLoadError } from '@/components/session-load-error'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  useChangeMemberRole,
  useMembers,
  useRemoveMember,
} from '@/hooks/use-company-people'
import { useCompanyPermissions } from '@/hooks/use-company-permissions'
import { useSession } from '@/hooks/use-session'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import type { CompanyRole, Member } from '@/lib/api/types'

import { SettingsHeader } from '../../../../_components/settings-header'
import { InviteDialog } from './invite-dialog'
import { PendingInvites } from './pending-invites'
import { companyRoles, peopleSortOrders, PeopleTable } from './people-table'
import { VerifyEmailNotice } from './verify-email-notice'

const filters = {
  busca: parseAsString.withDefault(''),
  papel: parseAsStringLiteral(companyRoles),
  ordem: parseAsStringLiteral(peopleSortOrders).withDefault('nome'),
}

/**
 * Configurações › {empresa} › Pessoas (Paper AUTH-10 e AUTH-08). As ações
 * aparecem conforme o CASL de `@capricorn/authz` com o papel do `/me`; a API
 * continua decidindo (403 e 409 `last_owner` viram avisos).
 */
export function PeopleView({ companyId }: { companyId: string }) {
  const t = useTranslations('company')
  const tCommon = useTranslations('common')
  const session = useSession()
  const me = session.data
  const company = me?.companies.find((c) => c.companyId === companyId)
  const can = useCompanyPermissions(company)

  const members = useMembers(companyId)
  const changeRole = useChangeMemberRole(companyId)
  const remove = useRemoveMember(companyId)

  const [{ busca, papel, ordem }, setFilters] = useQueryStates(filters)
  const [inviting, setInviting] = useState(false)
  // quem remover fica guardado depois de fechar: o diálogo ainda mostra o
  // nome durante a animação de saída
  const [removing, setRemoving] = useState<Member | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)

  if (session.isPending) {
    return <Skeleton className="h-40 w-full" />
  }
  if (session.isError) {
    return <SessionLoadError onRetry={() => void session.refetch()} />
  }
  if (!me || !company || !can) {
    return (
      <p role="alert" className="text-base text-danger-text">
        {t('notMember')}
      </p>
    )
  }

  const emailVerified = me.user.emailVerified
  const roleName = (role: CompanyRole) => t(`roles.${role}`)

  const onRoleChange = (member: Member, role: CompanyRole) =>
    changeRole.mutate(
      { membershipId: member.membershipId, role },
      {
        onSuccess: () =>
          toast.success(
            t('people.roleChanged', {
              name: member.name,
              role: roleName(role),
            }),
          ),
        onError: (error) => {
          const code = errorCodeOf(error)
          if (code === 'last_owner') {
            toast.error(t('people.lastOwner.title'), {
              description: t('people.lastOwner.description'),
            })
          } else if (
            code === 'forbidden' &&
            (member.role === 'owner' || role === 'owner')
          ) {
            toast.error(t('people.ownerLocked'))
          } else {
            toast.error(tCommon(errorMessageKey(error)))
          }
        },
      },
    )

  const confirmRemove = () => {
    if (!removing) return
    const { membershipId, name } = removing
    remove.mutate(membershipId, {
      onSuccess: () => {
        toast.success(
          t('people.removeDialog.success', { name, company: company.name }),
        )
        setRemoveOpen(false)
      },
    })
  }

  return (
    <section className="flex flex-col gap-6">
      <SettingsHeader
        title={t('people.title')}
        description={t('people.description')}
        actions={
          can.invite ? (
            <Button
              onClick={() => setInviting(true)}
              disabled={!emailVerified}
              className="h-9 bg-primary font-semibold text-on-primary hover:bg-primary-hover"
            >
              {t('people.invite')}
            </Button>
          ) : null
        }
      />

      {can.invite && !emailVerified ? (
        <VerifyEmailNotice email={me.user.email} />
      ) : null}
      {!can.manageMembers ? (
        <p className="rounded-sm bg-fill-1 px-3.5 py-3 text-sm text-text-muted">
          {t('people.memberNotice')}
        </p>
      ) : null}

      <div className="flex flex-col gap-2 @xl:flex-row @xl:items-center">
        <input
          type="search"
          aria-label={t('people.search')}
          placeholder={t('people.search')}
          value={busca}
          onChange={(event) =>
            void setFilters({ busca: event.target.value || null })
          }
          className="h-8 w-full min-w-0 rounded-sm border border-border bg-surface px-2.5 text-sm text-text outline-none placeholder:text-text-placeholder focus-visible:border-focus focus-visible:ring-2 focus-visible:ring-focus/30 @xl:max-w-xs dark:bg-fill-1"
        />
        <div className="flex gap-2">
          <NativeSelect
            aria-label={t('people.roleFilter')}
            value={papel ?? ''}
            onChange={(event) =>
              void setFilters({
                papel: (event.target.value || null) as CompanyRole | null,
              })
            }
          >
            <NativeSelectOption value="">
              {t('people.allRoles')}
            </NativeSelectOption>
            {companyRoles.map((role) => (
              <NativeSelectOption key={role} value={role}>
                {roleName(role)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label={t('people.sortLabel')}
            value={ordem}
            onChange={(event) =>
              void setFilters({
                ordem: event.target.value === 'papel' ? 'papel' : null,
              })
            }
          >
            <NativeSelectOption value="nome">
              {t('people.sort.name')}
            </NativeSelectOption>
            <NativeSelectOption value="papel">
              {t('people.sort.role')}
            </NativeSelectOption>
          </NativeSelect>
        </div>
      </div>

      {members.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          <span className="sr-only">{t('people.loading')}</span>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : members.isError ? (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-base text-danger-text">
            {t('people.loadError')}
          </p>
          <Button variant="outline" onClick={() => void members.refetch()}>
            {t('people.retry')}
          </Button>
        </div>
      ) : (
        <PeopleTable
          members={members.data}
          search={busca}
          roleFilter={papel}
          sort={ordem}
          rolesFor={can.rolesFor}
          // sair da empresa por aqui não está no design: sem "Remover" em si mesmo
          canRemove={(member) => !member.isYou && can.remove(member)}
          lockedHint={(member) =>
            can.manageMembers &&
            member.role === 'owner' &&
            can.rolesFor(member).length === 0
              ? t('people.ownerLocked')
              : null
          }
          onRoleChange={onRoleChange}
          onRemove={(member) => {
            remove.reset()
            setRemoving(member)
            setRemoveOpen(true)
          }}
          pendingId={
            changeRole.isPending
              ? (changeRole.variables?.membershipId ?? null)
              : null
          }
        />
      )}

      {can.seeInvites ? (
        <PendingInvites companyId={companyId} emailVerified={emailVerified} />
      ) : null}

      {can.invite ? (
        <InviteDialog
          open={inviting}
          onOpenChange={setInviting}
          companyId={companyId}
          companyName={company.name}
          roles={can.inviteRoles}
          email={me.user.email}
        />
      ) : null}

      <ConfirmDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        title={t('people.removeDialog.title', {
          name: removing?.name ?? '',
          company: company.name,
        })}
        description={t('people.removeDialog.description')}
        cancelLabel={t('people.removeDialog.cancel')}
        confirmLabel={t('people.removeDialog.confirm')}
        pendingLabel={t('people.removeDialog.confirming')}
        pending={remove.isPending}
        onConfirm={confirmRemove}
        error={remove.isError ? <ApiErrorBanner error={remove.error} /> : null}
      />
    </section>
  )
}
