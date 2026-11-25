'use client'

import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'

import { AuthButton } from '@/components/auth/auth-button'
import { AuthField } from '@/components/auth/auth-field'
import { AuthHeader } from '@/components/auth/auth-header'
import { AuthInput } from '@/components/auth/auth-input'
import { AuthResult } from '@/components/auth/auth-result'
import { authTextLinkClass } from '@/components/auth/auth-text-link'
import { CodeInput } from '@/components/auth/code-input'
import { FormBanner } from '@/components/auth/form-banner'
import { Spinner } from '@/components/ui/spinner'
import {
  type TwoFactorInput,
  useVerifyTwoFactor,
} from '@/hooks/use-verify-two-factor'
import { Link, useRouter } from '@/i18n/navigation'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import {
  type RecoveryCodeInput,
  recoveryCodeSchema,
  type TwoFactorCodeInput,
  twoFactorCodeSchema,
  type ValidationMessage,
} from '@/lib/validation/auth'

const CODE_ID = 'two-factor-code'
const RECOVERY_ID = 'two-factor-recovery-code'

type TwoFactorFormProps = {
  /** Caminho interno para onde ir depois de entrar (já validado). */
  next: string | null
}

/**
 * Segunda etapa do login (Paper AUTH-13 "Login · Desafio"): código do app
 * autenticador ou, como alternativa, um código de recuperação.
 */
export function TwoFactorForm({ next }: TwoFactorFormProps) {
  const t = useTranslations('twoFactor')
  const router = useRouter()
  const verify = useVerifyTwoFactor()
  const [mode, setMode] = useState<'app' | 'recovery'>('app')

  const submit = (input: TwoFactorInput) =>
    verify.mutate(input, { onSuccess: () => router.replace(next ?? '/') })

  const switchTo = (target: 'app' | 'recovery') => {
    verify.reset()
    setMode(target)
  }

  const code = verify.error ? errorCodeOf(verify.error) : null
  if (code === 'invalid_token') {
    const query = next ? `?${new URLSearchParams({ next })}` : ''
    return (
      <AuthResult
        icon="expired"
        title={t('expired.title')}
        description={t('expired.description')}
      >
        <AuthButton asChild>
          <Link href={`/login${query}`}>{t('expired.action')}</Link>
        </AuthButton>
      </AuthResult>
    )
  }

  return mode === 'app' ? (
    <AppCodeStep
      verify={verify}
      onSubmit={submit}
      onUseRecovery={() => switchTo('recovery')}
    />
  ) : (
    <RecoveryCodeStep
      verify={verify}
      onSubmit={submit}
      onUseApp={() => switchTo('app')}
    />
  )
}

type StepProps = {
  verify: ReturnType<typeof useVerifyTwoFactor>
}

/** Aviso geral (rede, 429…); `invalid_code` fica no campo. */
function useBanner(verify: StepProps['verify']) {
  const tCommon = useTranslations('common')
  if (!verify.error || errorCodeOf(verify.error) === 'invalid_code') return null
  return <FormBanner>{tCommon(errorMessageKey(verify.error))}</FormBanner>
}

function SubmitButton({
  pending,
  label,
  pendingLabel,
}: {
  pending: boolean
  label: string
  pendingLabel: string
}) {
  return (
    <AuthButton type="submit" className="w-full" disabled={pending}>
      {pending ? (
        <>
          <Spinner aria-hidden="true" role="presentation" />
          {pendingLabel}
        </>
      ) : (
        label
      )}
    </AuthButton>
  )
}

function AppCodeStep({
  verify,
  onSubmit,
  onUseRecovery,
}: StepProps & {
  onSubmit: (input: TwoFactorCodeInput) => void
  onUseRecovery: () => void
}) {
  const t = useTranslations('twoFactor')
  const tAuth = useTranslations('auth')
  const banner = useBanner(verify)
  const form = useForm<TwoFactorCodeInput>({
    resolver: zodResolver(twoFactorCodeSchema),
    defaultValues: { code: '' },
  })
  const validation = form.formState.errors.code?.message
  const error = validation
    ? tAuth(`validation.${validation as ValidationMessage}`)
    : verify.error && errorCodeOf(verify.error) === 'invalid_code'
      ? t('invalidCode')
      : undefined
  const busy = verify.isPending || verify.isSuccess

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-7"
    >
      <AuthHeader title={t('title')} description={t('description')} />
      {banner}

      <Controller
        control={form.control}
        name="code"
        render={({ field }) => (
          <CodeInput
            id={CODE_ID}
            label={t('codeLabel')}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={error}
          />
        )}
      />

      <div className="flex flex-col gap-4">
        <SubmitButton
          pending={busy}
          label={t('submit')}
          pendingLabel={t('submitting')}
        />
        <p className="flex flex-wrap justify-center gap-1.5 text-sm text-text-muted">
          {t('noApp')}
          <button
            type="button"
            className={authTextLinkClass}
            onClick={onUseRecovery}
          >
            {t('useRecovery')}
          </button>
        </p>
      </div>
    </form>
  )
}

function RecoveryCodeStep({
  verify,
  onSubmit,
  onUseApp,
}: StepProps & {
  onSubmit: (input: RecoveryCodeInput) => void
  onUseApp: () => void
}) {
  const t = useTranslations('twoFactor')
  const tAuth = useTranslations('auth')
  const banner = useBanner(verify)
  const form = useForm<RecoveryCodeInput>({
    resolver: zodResolver(recoveryCodeSchema),
    defaultValues: { recoveryCode: '' },
  })
  const validation = form.formState.errors.recoveryCode?.message
  const error = validation
    ? tAuth(`validation.${validation as ValidationMessage}`)
    : verify.error && errorCodeOf(verify.error) === 'invalid_code'
      ? t('invalidCode')
      : undefined
  const busy = verify.isPending || verify.isSuccess

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-7"
    >
      <AuthHeader
        title={t('recovery.title')}
        description={t('recovery.description')}
      />
      {banner}

      <AuthField id={RECOVERY_ID} label={t('recovery.label')} error={error}>
        <AuthInput
          id={RECOVERY_ID}
          autoComplete="one-time-code"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          placeholder={t('recovery.placeholder')}
          className="font-mono"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${RECOVERY_ID}-error` : undefined}
          {...form.register('recoveryCode')}
        />
      </AuthField>

      <div className="flex flex-col gap-4">
        <SubmitButton
          pending={busy}
          label={t('recovery.submit')}
          pendingLabel={t('submitting')}
        />
        <p className="text-center">
          <button
            type="button"
            className={authTextLinkClass}
            onClick={onUseApp}
          >
            {t('recovery.useApp')}
          </button>
        </p>
        <p className="text-center text-sm text-text-muted">
          {t('recovery.lostAll')} {t('recovery.askOwner')}
        </p>
      </div>
    </form>
  )
}
