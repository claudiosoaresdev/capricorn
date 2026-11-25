'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { SessionLoadError } from '@/components/session-load-error'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useSession } from '@/hooks/use-session'

import { SettingsHeader } from '../../_components/settings-header'
import { DisableTwoFactorDialog } from './disable-two-factor-dialog'
import { EnableTwoFactorDialog } from './enable-two-factor-dialog'
import { RegenerateCodesDialog } from './regenerate-codes-dialog'

type OpenDialog = 'enable' | 'regenerate' | 'disable' | null

/**
 * Configurações › Duas etapas (Paper AUTH-13). O estado vem do `/me`
 * (`twoFactor`); ligar, desligar e gerar códigos recarregam a sessão.
 */
export function TwoFactorSection() {
  const t = useTranslations('settings.twoFactor')
  const session = useSession()
  const twoFactor = session.data?.twoFactor
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const close = () => setDialog(null)

  return (
    <section className="flex flex-col gap-6" aria-labelledby="two-factor-title">
      <SettingsHeader
        id="two-factor-title"
        title={t('title')}
        description={t('description')}
        level={2}
      />

      <div className="flex max-w-2xl flex-col gap-4 rounded-md border border-border p-5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-md font-semibold text-text">{t('app')}</p>
          {twoFactor ? (
            <span
              className={cn(
                'rounded-full px-2 text-xs font-semibold',
                twoFactor.enabled
                  ? 'bg-live-bg text-live-text'
                  : 'bg-fill-2 text-text-muted',
              )}
            >
              {twoFactor.enabled ? t('status.on') : t('status.off')}
            </span>
          ) : null}
        </div>
        <p className="text-base text-text-muted">{t('appHint')}</p>
        {session.isError ? (
          <SessionLoadError onRetry={() => void session.refetch()} />
        ) : !twoFactor ? (
          <div aria-busy="true">
            <span className="sr-only">{t('loading')}</span>
            <Skeleton className="h-9 w-40" />
          </div>
        ) : twoFactor.enabled ? (
          <>
            <p
              className={cn(
                'text-sm',
                twoFactor.recoveryCodesLeft <= 2
                  ? 'text-warn-text'
                  : 'text-text-muted',
              )}
            >
              {t('codesLeft', { count: twoFactor.recoveryCodesLeft })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => setDialog('regenerate')}
                className="h-9 font-semibold"
              >
                {t('regenerate')}
              </Button>
              <Button
                variant="outline"
                onClick={() => setDialog('disable')}
                className="h-9 font-semibold text-danger-text"
              >
                {t('disable')}
              </Button>
            </div>
          </>
        ) : (
          <div>
            <Button
              onClick={() => setDialog('enable')}
              className="h-9 bg-primary font-semibold text-on-primary hover:bg-primary-hover"
            >
              {t('enable')}
            </Button>
          </div>
        )}
      </div>

      <p className="max-w-2xl text-sm text-text-muted">{t('mobileNote')}</p>

      <EnableTwoFactorDialog open={dialog === 'enable'} onClose={close} />
      <RegenerateCodesDialog open={dialog === 'regenerate'} onClose={close} />
      <DisableTwoFactorDialog open={dialog === 'disable'} onClose={close} />
    </section>
  )
}
