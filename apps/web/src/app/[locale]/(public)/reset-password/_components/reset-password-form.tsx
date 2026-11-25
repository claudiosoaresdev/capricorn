'use client'

import { Controller, useForm, useWatch } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'

import { AuthHeader } from '@/components/auth/auth-header'
import { AuthResult } from '@/components/auth/auth-result'
import { PasswordHint } from '@/components/auth/password-hint'
import { PasswordInput } from '@/components/auth/password-input'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { useFieldMessage } from '@/hooks/use-field-message'
import { useResetPassword } from '@/hooks/use-reset-password'
import { useUrlToken } from '@/hooks/use-url-token'
import { Link } from '@/i18n/navigation'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import {
  apiPasswordError,
  type ResetPasswordInput,
  resetPasswordSchema,
} from '@/lib/validation/auth'

const PASSWORD_ID = 'reset-password-new'
const HINT_ID = 'reset-password-new-hint'

/**
 * Redefinir senha (Paper AUTH-04 "Nova senha") → "Senha alterada", ou
 * "Link expirado" (token ausente, vencido ou já usado).
 */
export function ResetPasswordForm() {
  const t = useTranslations('resetPassword')
  const tAuth = useTranslations('auth')
  const tCommon = useTranslations('common')
  const fieldMessage = useFieldMessage()
  const token = useUrlToken()
  const reset = useResetPassword()

  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: '' },
  })
  const password = useWatch({ control: form.control, name: 'newPassword' })

  const code = reset.error ? errorCodeOf(reset.error) : null
  // invalid_request: o único campo além da senha (já validada aqui) é o token
  if (!token || code === 'invalid_token' || code === 'invalid_request') {
    return (
      <AuthResult
        icon="expired"
        title={t('invalid.title')}
        description={t('invalid.description')}
      >
        <Button size="xl" asChild>
          <Link href="/forgot-password">{t('invalid.requestNew')}</Link>
        </Button>
      </AuthResult>
    )
  }

  if (reset.isSuccess) {
    return (
      <AuthResult
        icon="success"
        title={t('success.title')}
        description={t('success.description')}
      >
        <Button size="xl" asChild>
          <Link href="/sign-in">{t('success.signIn')}</Link>
        </Button>
      </AuthResult>
    )
  }

  const onSubmit = form.handleSubmit(({ newPassword }) =>
    reset.mutate(
      { token, newPassword },
      {
        onError: (error) => {
          const message = apiPasswordError(error)
          if (message) form.setError('newPassword', { message })
        },
      },
    ),
  )

  const bannerError =
    reset.error && !apiPasswordError(reset.error)
      ? tCommon(errorMessageKey(reset.error))
      : null

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-7">
      <AuthHeader
        eyebrow={t('eyebrow')}
        title={t('title')}
        description={t('description')}
      />

      {bannerError ? <FormAlert>{bannerError}</FormAlert> : null}

      <Controller
        name="newPassword"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor={PASSWORD_ID}>
              {tAuth('fields.newPassword')}
            </FieldLabel>
            <PasswordInput
              {...field}
              id={PASSWORD_ID}
              autoComplete="new-password"
              aria-invalid={fieldState.invalid || undefined}
              aria-describedby={
                fieldState.invalid ? `${PASSWORD_ID}-error` : HINT_ID
              }
            />
            <FieldError id={`${PASSWORD_ID}-error`}>
              {fieldMessage(fieldState.error)}
            </FieldError>
            {fieldState.invalid ? null : (
              <PasswordHint id={HINT_ID} password={password} />
            )}
          </Field>
        )}
      />

      <Button
        size="xl"
        type="submit"
        className="w-full"
        disabled={reset.isPending}
      >
        {reset.isPending ? (
          <>
            <Spinner aria-hidden="true" role="presentation" />
            {t('submitting')}
          </>
        ) : (
          t('submit')
        )}
      </Button>
    </form>
  )
}
