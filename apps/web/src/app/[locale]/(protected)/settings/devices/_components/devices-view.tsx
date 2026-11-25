'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { parseAsBoolean, parseAsStringLiteral, useQueryState } from 'nuqs'
import { toast } from 'sonner'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { useLogout } from '@/hooks/use-logout'
import {
  useRevokeOtherSessions,
  useRevokeSession,
  useSessions,
} from '@/hooks/use-sessions'
import { useRouter } from '@/i18n/navigation'
import type { DeviceSession } from '@/lib/api/types'

import { SettingsHeader } from '../../_components/settings-header'
import { deviceSortOrders, DevicesTable } from './devices-table'
import { PairingDialog } from './pairing-dialog'
import { RenameSessionDialog } from './rename-session-dialog'

/**
 * Configurações › Aparelhos (Paper AUTH-06): lista com ordem na URL
 * (`?ordem=`), renomear, desconectar um ou os outros, e "Parear celular"
 * (`?parear=true`).
 */
export function DevicesView({ pairingApiUrl }: { pairingApiUrl: string }) {
  const t = useTranslations('settings.devices')
  const router = useRouter()
  const sessions = useSessions()
  const revoke = useRevokeSession()
  const revokeOthers = useRevokeOtherSessions()
  const logout = useLogout()

  const [sort, setSort] = useQueryState(
    'ordem',
    parseAsStringLiteral(deviceSortOrders).withDefault('recentes'),
  )
  const [pairing, setPairing] = useQueryState(
    'parear',
    parseAsBoolean.withDefault(false),
  )
  const [renaming, setRenaming] = useState<DeviceSession | null>(null)
  const [revoking, setRevoking] = useState<DeviceSession | null>(null)
  const [revokingOthers, setRevokingOthers] = useState(false)

  const list = sessions.data ?? []
  const hasOthers = list.some((session) => !session.current)

  const signOut = () =>
    logout.mutate(undefined, { onSettled: () => router.replace('/sign-in') })

  const confirmRevoke = () => {
    if (!revoking) return
    const { id, deviceName } = revoking
    revoke.mutate(id, {
      onSuccess: () => {
        toast.success(t('revokeDialog.success', { name: deviceName }))
        setRevoking(null)
      },
    })
  }

  const confirmRevokeOthers = () =>
    revokeOthers.mutate(undefined, {
      onSuccess: ({ revoked }) => {
        toast.success(t('revokeOthersDialog.success', { count: revoked }))
        setRevokingOthers(false)
      },
    })

  return (
    <section className="flex flex-col gap-6">
      <SettingsHeader
        title={t('title')}
        description={t('description')}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => {
                revokeOthers.reset()
                setRevokingOthers(true)
              }}
              size="lg"
              disabled={!hasOthers}
              className="font-semibold"
            >
              {t('revokeOthers')}
            </Button>
            <Button
              size="lg"
              onClick={() => void setPairing(true)}
              className="font-semibold"
            >
              {t('pair')}
            </Button>
          </>
        }
      />

      {sessions.isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          <span className="sr-only">{t('loading')}</span>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : sessions.isError ? (
        <div className="flex flex-col items-start gap-3">
          <FormAlert>{t('loadError')}</FormAlert>
          <Button variant="outline" onClick={() => void sessions.refetch()}>
            {t('retry')}
          </Button>
        </div>
      ) : list.length === 0 ? (
        <Empty className="items-start p-0 text-left">
          <EmptyDescription className="text-base text-text-muted">
            {t('empty')}
          </EmptyDescription>
        </Empty>
      ) : (
        <DevicesTable
          sessions={list}
          sort={sort}
          onSortChange={(next) => void setSort(next)}
          onRename={setRenaming}
          onRevoke={(session) => {
            revoke.reset()
            setRevoking(session)
          }}
          onSignOut={signOut}
        />
      )}

      <p className="max-w-xl text-sm text-text-muted">{t('footer')}</p>

      <RenameSessionDialog
        session={renaming}
        onClose={() => setRenaming(null)}
      />

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title={t('revokeDialog.title', { name: revoking?.deviceName ?? '' })}
        description={
          revoking?.deviceKind === 'mobile'
            ? t('revokeDialog.mobile')
            : t('revokeDialog.desktop')
        }
        cancelLabel={t('revokeDialog.cancel')}
        confirmLabel={t('revokeDialog.confirm')}
        pendingLabel={t('revokeDialog.confirming')}
        pending={revoke.isPending}
        onConfirm={confirmRevoke}
        error={revoke.isError ? <ApiErrorBanner error={revoke.error} /> : null}
      />

      <ConfirmDialog
        open={revokingOthers}
        onOpenChange={setRevokingOthers}
        title={t('revokeOthersDialog.title')}
        description={t('revokeOthersDialog.description')}
        cancelLabel={t('revokeOthersDialog.cancel')}
        confirmLabel={t('revokeOthersDialog.confirm')}
        pendingLabel={t('revokeOthersDialog.confirming')}
        pending={revokeOthers.isPending}
        onConfirm={confirmRevokeOthers}
        error={
          revokeOthers.isError ? (
            <ApiErrorBanner error={revokeOthers.error} />
          ) : null
        }
      />

      <PairingDialog
        open={pairing}
        onOpenChange={(open) => void setPairing(open ? true : null)}
        apiUrl={pairingApiUrl}
      />
    </section>
  )
}
