'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { Button } from '@/components/ui/button'
import { useTwoFactorStatus } from '@/hooks/use-two-factor'

import { SettingsHeader } from '../../_components/settings-header'
import { DisableTwoFactorDialog } from './disable-two-factor-dialog'
import { EnableTwoFactorDialog } from './enable-two-factor-dialog'
import { RegenerateCodesDialog } from './regenerate-codes-dialog'

type OpenDialog = 'enable' | 'regenerate' | 'disable' | null

const pillTone = {
  on: 'bg-live-bg text-live-text',
  off: 'bg-fill-2 text-text-muted',
  unknown: 'bg-warn-bg text-warn-text',
}

/**
 * Configurações › Duas etapas (Paper AUTH-13). A API não diz se está ligada:
 * sem saber, mostra as três ações e cada uma avisa se não vale (403).
 */
export function TwoFactorSection() {
  const t = useTranslations('settings.twoFactor')
  const status = useTwoFactorStatus().data
  const [dialog, setDialog] = useState<OpenDialog>(null)
  const close = () => setDialog(null)

  const canEnable = status !== 'on'
  const canManage = status !== 'off'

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
          <span
            className={cn(
              'rounded-full px-2 text-xs font-semibold',
              pillTone[status],
            )}
          >
            {t(`status.${status}`)}
          </span>
        </div>
        <p className="text-base text-text-muted">{t('appHint')}</p>
        {status === 'unknown' ? (
          <p className="text-sm text-text-muted">{t('unknownHint')}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {canEnable ? (
            <Button
              onClick={() => setDialog('enable')}
              className="h-9 bg-primary font-semibold text-on-primary hover:bg-primary-hover"
            >
              {t('enable')}
            </Button>
          ) : null}
          {canManage ? (
            <>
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
            </>
          ) : null}
        </div>
      </div>

      <p className="max-w-2xl text-sm text-text-muted">{t('mobileNote')}</p>

      <EnableTwoFactorDialog open={dialog === 'enable'} onClose={close} />
      <RegenerateCodesDialog open={dialog === 'regenerate'} onClose={close} />
      <DisableTwoFactorDialog open={dialog === 'disable'} onClose={close} />
    </section>
  )
}
