'use client'

import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'

import { useQueryClient } from '@tanstack/react-query'
import { CircleCheckIcon, TimerOffIcon, XIcon } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Spinner } from '@/components/ui/spinner'
import { usePairingStatus, useStartPairing } from '@/hooks/use-pairing'
import { useSecondsUntil } from '@/hooks/use-seconds-until'
import { sessionsQueryKey } from '@/hooks/use-sessions'
import { formatCountdown } from '@/lib/countdown'
import { pairingPhase, pairingQrPayload } from '@/lib/pairing'

type PairingDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** URL da API que o celular alcança (vai no QR). */
  apiUrl: string
}

/** Janela "Parear celular" (Paper AUTH-05 · Mostrar código). */
export function PairingDialog({
  open,
  onOpenChange,
  apiUrl,
}: PairingDialogProps) {
  const t = useTranslations('settings.pairing')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="gap-0 overflow-hidden p-0 sm:max-w-[560px]"
      >
        <DialogHeader className="flex-row items-center justify-between gap-4 border-b border-border px-6 py-5">
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogClose asChild>
            <Button variant="ghost" size="icon-sm" aria-label={t('close')}>
              <XIcon />
            </Button>
          </DialogClose>
        </DialogHeader>
        <DialogDescription className="sr-only">
          {t('description')}
        </DialogDescription>
        {/* montado só com a janela aberta: abrir gera um código novo */}
        {open ? (
          <PairingSession apiUrl={apiUrl} onDone={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function PairingSession({
  apiUrl,
  onDone,
}: {
  apiUrl: string
  onDone: () => void
}) {
  const t = useTranslations('settings.pairing')
  const queryClient = useQueryClient()
  const start = useStartPairing()
  const startPairing = start.mutate

  useEffect(() => {
    startPairing()
  }, [startPairing])

  const pairing = start.data ?? null
  const secondsLeft = useSecondsUntil(pairing?.expiresAt ?? null)
  const status = usePairingStatus(
    pairing?.pairingId ?? null,
    pairing !== null && secondsLeft > 0,
  )
  const phase = pairingPhase({
    hasPairing: pairing !== null,
    status: status.data?.status,
    secondsLeft,
  })
  const deviceName = status.data?.deviceName ?? ''

  // pareou: avisa uma vez por código e recarrega a lista de aparelhos
  const announced = useRef<string | null>(null)
  useEffect(() => {
    if (phase !== 'paired' || !pairing) return
    if (announced.current === pairing.pairingId) return
    announced.current = pairing.pairingId
    toast.success(t('toast', { name: deviceName }))
    void queryClient.invalidateQueries({ queryKey: sessionsQueryKey })
  }, [phase, pairing, deviceName, queryClient, t])

  if (phase === 'paired') {
    return (
      <Empty variant="inline" className="px-6 py-8 text-wrap">
        <EmptyMedia className="mb-0">
          <CircleCheckIcon
            aria-hidden="true"
            className="size-8 text-live-text"
          />
        </EmptyMedia>
        <EmptyHeader role="status" className="max-w-none items-start gap-1.5">
          <EmptyTitle className="font-display text-xl font-bold tracking-tight text-text">
            {t('paired.title')}
          </EmptyTitle>
          <EmptyDescription className="text-base text-text-muted">
            {t('paired.description', { name: deviceName })}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="max-w-none items-start">
          <Button size="xl" onClick={onDone}>
            {t('paired.done')}
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  const newCode = (
    <Button
      variant="outline"
      size="sm"
      onClick={() => startPairing()}
      disabled={start.isPending}
      className="shrink-0"
    >
      {t('newCode')}
    </Button>
  )

  return (
    <>
      <div className="flex flex-col gap-6 px-6 py-6 sm:flex-row">
        <div className="relative flex size-[200px] shrink-0 items-center justify-center self-center rounded-md border border-border bg-white p-3 sm:self-start">
          {pairing && phase === 'waiting' ? (
            <QRCodeSVG
              value={pairingQrPayload(pairing.code, apiUrl)}
              title={t('qrLabel')}
              size={176}
              level="M"
              bgColor="#FFFFFF"
              fgColor="#0D0B14"
            />
          ) : phase === 'expired' ? (
            <TimerOffIcon
              aria-hidden="true"
              className="size-10 text-text-disabled"
            />
          ) : (
            <Spinner aria-hidden="true" className="size-6 text-[#0D0B14]" />
          )}
        </div>
        <div className="flex flex-col gap-4">
          {phase === 'expired' ? (
            // ao lado do QR: só o texto do estado (sem ícone nem botão)
            <Empty variant="inline" className="flex-none gap-0 text-wrap">
              <EmptyHeader
                role="status"
                className="max-w-none items-start gap-1.5"
              >
                <EmptyTitle className="font-sans text-md font-semibold tracking-normal text-text">
                  {t('expired.title')}
                </EmptyTitle>
                <EmptyDescription className="text-base text-text-muted">
                  {t('expired.description')}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ol className="flex flex-col gap-3">
              {(['open', 'connect', 'scan'] as const).map((step, index) => (
                <li key={step} className="flex gap-3 text-base text-text">
                  <span className="font-mono font-bold text-primary-text">
                    {index + 1}
                  </span>
                  {t(`steps.${step}`)}
                </li>
              ))}
            </ol>
          )}
          <p className="text-sm text-text-muted">{t('warning')}</p>
          {start.isError ? <ApiErrorBanner error={start.error} /> : null}
        </div>
      </div>
      <DialogFooter className="mx-0 mb-0 flex-row flex-wrap items-center justify-between gap-3 rounded-none border-border bg-fill-1 px-6 py-4 sm:justify-between">
        <p className="flex items-center gap-2 text-sm text-text-muted">
          {phase === 'waiting' ? (
            <>
              <Spinner aria-hidden="true" className="size-3.5 text-info" />
              <span>
                {t('waiting', { time: formatCountdown(secondsLeft) })}
              </span>
            </>
          ) : phase === 'starting' && start.isPending ? (
            <>
              <Spinner aria-hidden="true" className="size-3.5 text-info" />
              <span>{t('starting')}</span>
            </>
          ) : null}
        </p>
        {newCode}
      </DialogFooter>
    </>
  )
}
