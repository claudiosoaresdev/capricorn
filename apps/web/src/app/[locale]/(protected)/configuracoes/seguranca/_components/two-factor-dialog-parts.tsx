'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { FormBanner } from '@/components/auth/form-banner'
import { Button } from '@/components/ui/button'
import { DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { errorCodeOf } from '@/lib/api/errors'

/** Cabeçalho dos passos (eyebrow mono, título display, texto muted). */
export function StepHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow?: string
  title: string
  description: string
}) {
  return (
    <div className="flex flex-col gap-2">
      {eyebrow ? (
        <p className="font-mono text-2xs tracking-[0.12em] text-text-muted uppercase">
          {eyebrow}
        </p>
      ) : null}
      <DialogTitle className="font-display text-xl font-bold tracking-tight">
        {title}
      </DialogTitle>
      <DialogDescription className="text-base text-text-muted">
        {description}
      </DialogDescription>
    </div>
  )
}

/** Erros que os formulários das duas etapas mostram no próprio campo. */
export const FIELD_ERRORS = ['invalid_credentials', 'invalid_code'] as const

/**
 * Aviso geral de um erro das duas etapas: `forbidden` diz o estado
 * (`forbiddenMessage`); erros de campo não aparecem aqui; o resto (429
 * incluído) vai para o ApiErrorBanner.
 */
export function TwoFactorErrorBanner({
  error,
  forbiddenMessage,
}: {
  error: unknown
  forbiddenMessage: string
}) {
  if (!error) return null
  const code = errorCodeOf(error)
  if ((FIELD_ERRORS as readonly string[]).includes(code)) return null
  if (code === 'forbidden') return <FormBanner>{forbiddenMessage}</FormBanner>
  return <ApiErrorBanner error={error} />
}

/** "Cancelar" + ação principal (primário ou destrutivo). */
export function StepActions({
  onCancel,
  submitLabel,
  pendingLabel,
  pending,
  destructive = false,
  extra,
}: {
  onCancel: () => void
  submitLabel: string
  pendingLabel: string
  pending: boolean
  destructive?: boolean
  extra?: ReactNode
}) {
  const t = useTranslations('settings.twoFactor')
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      {extra}
      <Button
        type="button"
        variant="outline"
        onClick={onCancel}
        className="h-10 font-semibold"
      >
        {t('cancel')}
      </Button>
      <Button
        type="submit"
        disabled={pending}
        className={
          destructive
            ? 'h-10 bg-danger font-semibold text-white hover:bg-danger/90'
            : 'h-10 bg-primary font-semibold text-on-primary hover:bg-primary-hover'
        }
      >
        {pending ? (
          <>
            <Spinner aria-hidden="true" role="presentation" />
            {pendingLabel}
          </>
        ) : (
          submitLabel
        )}
      </Button>
    </div>
  )
}
