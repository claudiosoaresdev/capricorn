'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'

import { AuthButton } from '@/components/auth/auth-button'
import { AuthField } from '@/components/auth/auth-field'
import { AuthFooterLink } from '@/components/auth/auth-footer-link'
import { AuthHeader } from '@/components/auth/auth-header'
import { AuthInput } from '@/components/auth/auth-input'
import { AuthResult } from '@/components/auth/auth-result'
import { FormBanner } from '@/components/auth/form-banner'
import { Spinner } from '@/components/ui/spinner'
import { useForgotPassword } from '@/hooks/use-forgot-password'
import { Link } from '@/i18n/navigation'
import { errorMessageKey } from '@/lib/api/errors'
import {
  type ForgotPasswordInput,
  forgotPasswordSchema,
  type ValidationMessage,
} from '@/lib/validation/auth'

const EMAIL_ID = 'forgot-password-email'

/** Esqueci a senha (Paper "Pedir link") → "Link enviado". */
export function ForgotPasswordForm() {
  const t = useTranslations('forgotPassword')
  const tAuth = useTranslations('auth')
  const tCommon = useTranslations('common')
  const forgot = useForgotPassword()
  // e-mail do pedido aceito; reenviar não volta ao formulário
  const [sentTo, setSentTo] = useState<string | null>(null)

  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  })
  const emailError = form.formState.errors.email?.message

  const onSubmit = form.handleSubmit((input) =>
    forgot.mutate(input, { onSuccess: () => setSentTo(input.email) }),
  )

  const resend = () => {
    if (!sentTo) return
    forgot.mutate(
      { email: sentTo },
      { onSuccess: () => toast.success(t('sent.resent')) },
    )
  }

  const bannerError = forgot.error
    ? tCommon(errorMessageKey(forgot.error))
    : null

  if (sentTo) {
    return (
      <div className="flex flex-col gap-7">
        {bannerError ? <FormBanner>{bannerError}</FormBanner> : null}
        <AuthResult
          icon="mail"
          title={t('sent.title')}
          description={t('sent.description', { email: sentTo })}
        >
          <AuthButton asChild>
            <Link href="/sign-in">{t('sent.backToSignIn')}</Link>
          </AuthButton>
          <AuthButton
            tone="secondary"
            onClick={resend}
            disabled={forgot.isPending}
          >
            {forgot.isPending ? (
              <Spinner aria-hidden="true" role="presentation" />
            ) : null}
            {t('sent.resend')}
          </AuthButton>
        </AuthResult>
      </div>
    )
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-7">
      <AuthHeader title={t('title')} description={t('description')} />

      {bannerError ? <FormBanner>{bannerError}</FormBanner> : null}

      <AuthField
        id={EMAIL_ID}
        label={tAuth('fields.email')}
        error={
          emailError
            ? tAuth(`validation.${emailError as ValidationMessage}`)
            : undefined
        }
      >
        <AuthInput
          id={EMAIL_ID}
          type="email"
          autoComplete="email"
          inputMode="email"
          spellCheck={false}
          placeholder={tAuth('fields.emailPlaceholder')}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? `${EMAIL_ID}-error` : undefined}
          {...form.register('email')}
        />
      </AuthField>

      <div className="flex flex-col gap-4">
        <AuthButton
          type="submit"
          className="w-full"
          disabled={forgot.isPending}
        >
          {forgot.isPending ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('submitting')}
            </>
          ) : (
            t('submit')
          )}
        </AuthButton>
        <AuthFooterLink
          prompt={t('remembered')}
          label={t('signIn')}
          href="/sign-in"
        />
      </div>
    </form>
  )
}
