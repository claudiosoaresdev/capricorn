'use client'

import { useForm, useWatch } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'

import { AuthButton } from '@/components/auth/auth-button'
import { AuthField } from '@/components/auth/auth-field'
import { AuthHeader } from '@/components/auth/auth-header'
import { AuthResult } from '@/components/auth/auth-result'
import { FormBanner } from '@/components/auth/form-banner'
import { PasswordHint } from '@/components/auth/password-hint'
import { PasswordInput } from '@/components/auth/password-input'
import { Spinner } from '@/components/ui/spinner'
import { useResetPassword } from '@/hooks/use-reset-password'
import { useUrlToken } from '@/hooks/use-url-token'
import { Link } from '@/i18n/navigation'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import {
  apiPasswordError,
  type ResetPasswordInput,
  resetPasswordSchema,
  type ValidationMessage,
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
  const token = useUrlToken()
  const reset = useResetPassword()

  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: '' },
  })
  const password = useWatch({ control: form.control, name: 'newPassword' })
  const passwordError = form.formState.errors.newPassword?.message

  const code = reset.error ? errorCodeOf(reset.error) : null
  // invalid_request: o único campo além da senha (já validada aqui) é o token
  if (!token || code === 'invalid_token' || code === 'invalid_request') {
    return (
      <AuthResult
        icon="expired"
        title={t('invalid.title')}
        description={t('invalid.description')}
      >
        <AuthButton asChild>
          <Link href="/forgot-password">{t('invalid.requestNew')}</Link>
        </AuthButton>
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
        <AuthButton asChild>
          <Link href="/sign-in">{t('success.signIn')}</Link>
        </AuthButton>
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

      {bannerError ? <FormBanner>{bannerError}</FormBanner> : null}

      <AuthField
        id={PASSWORD_ID}
        label={tAuth('fields.newPassword')}
        error={
          passwordError
            ? tAuth(`validation.${passwordError as ValidationMessage}`)
            : undefined
        }
        hint={<PasswordHint id={HINT_ID} password={password} />}
      >
        <PasswordInput
          id={PASSWORD_ID}
          autoComplete="new-password"
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={passwordError ? `${PASSWORD_ID}-error` : HINT_ID}
          {...form.register('newPassword')}
        />
      </AuthField>

      <AuthButton type="submit" className="w-full" disabled={reset.isPending}>
        {reset.isPending ? (
          <>
            <Spinner aria-hidden="true" role="presentation" />
            {t('submitting')}
          </>
        ) : (
          t('submit')
        )}
      </AuthButton>
    </form>
  )
}
