'use client'

import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'

import { AuthHeader } from '@/components/auth/auth-header'
import { AuthResult } from '@/components/auth/auth-result'
import { AuthTextButton } from '@/components/auth/auth-text-link'
import { CodeInput } from '@/components/auth/code-input'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useFieldMessage } from '@/hooks/use-field-message'
import {
  type TwoFactorInput,
  useVerifyTwoFactor,
} from '@/hooks/use-verify-two-factor'
import { Link, useRouter } from '@/i18n/navigation'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import { withNext } from '@/lib/auth/paths'
import {
  type RecoveryCodeInput,
  recoveryCodeSchema,
  type TwoFactorCodeInput,
  twoFactorCodeSchema,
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
    return (
      <AuthResult
        icon="expired"
        title={t('expired.title')}
        description={t('expired.description')}
      >
        <Button size="xl" asChild>
          <Link href={withNext('/sign-in', next)}>{t('expired.action')}</Link>
        </Button>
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
  return <FormAlert>{tCommon(errorMessageKey(verify.error))}</FormAlert>
}

/** `invalid_code` da API vira erro no campo. */
function useInvalidCode(verify: StepProps['verify']) {
  const t = useTranslations('twoFactor')
  return verify.error && errorCodeOf(verify.error) === 'invalid_code'
    ? t('invalidCode')
    : undefined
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
    <Button size="xl" type="submit" className="w-full" disabled={pending}>
      {pending ? (
        <>
          <Spinner aria-hidden="true" role="presentation" />
          {pendingLabel}
        </>
      ) : (
        label
      )}
    </Button>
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
  const fieldMessage = useFieldMessage()
  const banner = useBanner(verify)
  const invalidCode = useInvalidCode(verify)
  const form = useForm<TwoFactorCodeInput>({
    resolver: zodResolver(twoFactorCodeSchema),
    defaultValues: { code: '' },
  })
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
        render={({ field, fieldState }) => (
          <CodeInput
            id={CODE_ID}
            label={t('codeLabel')}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={fieldMessage(fieldState.error) ?? invalidCode}
          />
        )}
      />

      <div className="flex flex-col gap-4">
        <SubmitButton
          pending={busy}
          label={t('submit')}
          pendingLabel={t('submitting')}
        />
        <p className="flex flex-wrap items-center justify-center gap-1.5 text-sm text-text-muted">
          {t('noApp')}
          <AuthTextButton onClick={onUseRecovery}>
            {t('useRecovery')}
          </AuthTextButton>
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
  const fieldMessage = useFieldMessage()
  const banner = useBanner(verify)
  const invalidCode = useInvalidCode(verify)
  const form = useForm<RecoveryCodeInput>({
    resolver: zodResolver(recoveryCodeSchema),
    defaultValues: { recoveryCode: '' },
  })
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

      <Controller
        name="recoveryCode"
        control={form.control}
        render={({ field, fieldState }) => {
          const error = fieldMessage(fieldState.error) ?? invalidCode
          return (
            <Field data-invalid={error ? true : undefined}>
              <FieldLabel htmlFor={RECOVERY_ID}>
                {t('recovery.label')}
              </FieldLabel>
              <Input
                {...field}
                id={RECOVERY_ID}
                size="lg"
                autoComplete="one-time-code"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                placeholder={t('recovery.placeholder')}
                className="font-mono"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${RECOVERY_ID}-error` : undefined}
              />
              <FieldError id={`${RECOVERY_ID}-error`}>{error}</FieldError>
            </Field>
          )
        }}
      />

      <div className="flex flex-col gap-4">
        <SubmitButton
          pending={busy}
          label={t('recovery.submit')}
          pendingLabel={t('submitting')}
        />
        <p className="text-center">
          <AuthTextButton onClick={onUseApp}>
            {t('recovery.useApp')}
          </AuthTextButton>
        </p>
        <p className="text-center text-sm text-text-muted">
          {t('recovery.lostAll')} {t('recovery.askOwner')}
        </p>
      </div>
    </form>
  )
}
