'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { SessionLoadError } from '@/components/session-load-error'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useSession } from '@/hooks/use-session'

import { SettingsHeader } from '../../_components/settings-header'
import { DisableTwoFactorDialog } from './disable-two-factor-dialog'
import { EnableTwoFactorDialog } from './enable-two-factor-dialog'
import { RegenerateCodesDialog } from './regenerate-codes-dialog'

type OpenDialog = 'enable' | 'regenerate' | 'disable' | null

/** Ações no fluxo do cartão: sem a faixa (borda/fundo) do CardFooter. */
const FOOTER = 'flex-wrap gap-2 rounded-none border-t-0 bg-transparent pt-0'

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

      {/* p-5 do design: o espaçamento do Card vem de --card-spacing */}
      <Card className="max-w-2xl gap-4 bg-transparent ring-border [--card-spacing:--spacing(5)]">
        <CardHeader className="flex flex-wrap items-center gap-x-2 gap-y-4">
          <CardTitle className="font-sans text-md font-semibold text-text">
            {t('app')}
          </CardTitle>
          {twoFactor ? (
            <CardAction className="self-center">
              <Badge
                variant={twoFactor.enabled ? 'live' : 'muted'}
                shape="pill"
              >
                {twoFactor.enabled ? t('status.on') : t('status.off')}
              </Badge>
            </CardAction>
          ) : null}
          <CardDescription className="basis-full text-base text-text-muted">
            {t('appHint')}
          </CardDescription>
        </CardHeader>
        {session.isError ? (
          <CardContent>
            <SessionLoadError onRetry={() => void session.refetch()} />
          </CardContent>
        ) : !twoFactor ? (
          <CardContent aria-busy="true">
            <span className="sr-only">{t('loading')}</span>
            <Skeleton className="h-9 w-40" />
          </CardContent>
        ) : twoFactor.enabled ? (
          <>
            <CardContent>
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
            </CardContent>
            <CardFooter className={FOOTER}>
              <Button
                variant="outline"
                size="lg"
                onClick={() => setDialog('regenerate')}
                className="font-semibold"
              >
                {t('regenerate')}
              </Button>
              <Button
                variant="destructive-outline"
                size="lg"
                onClick={() => setDialog('disable')}
              >
                {t('disable')}
              </Button>
            </CardFooter>
          </>
        ) : (
          <CardFooter className={FOOTER}>
            <Button
              size="lg"
              onClick={() => setDialog('enable')}
              className="font-semibold"
            >
              {t('enable')}
            </Button>
          </CardFooter>
        )}
      </Card>

      <p className="max-w-2xl text-sm text-text-muted">{t('mobileNote')}</p>

      <EnableTwoFactorDialog open={dialog === 'enable'} onClose={close} />
      <RegenerateCodesDialog open={dialog === 'regenerate'} onClose={close} />
      <DisableTwoFactorDialog open={dialog === 'disable'} onClose={close} />
    </section>
  )
}
