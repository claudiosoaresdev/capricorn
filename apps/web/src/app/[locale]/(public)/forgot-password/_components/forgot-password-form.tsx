'use client'

import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'

import { AuthFooterLink } from '@/components/auth/auth-footer-link'
import { AuthHeader } from '@/components/auth/auth-header'
import { AuthResult } from '@/components/auth/auth-result'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useFieldMessage } from '@/hooks/use-field-message'
import { useForgotPassword } from '@/hooks/use-forgot-password'
import { Link } from '@/i18n/navigation'
import { errorMessageKey } from '@/lib/api/errors'
import {
  type ForgotPasswordInput,
  forgotPasswordSchema,
} from '@/lib/validation/auth'

const EMAIL_ID = 'forgot-password-email'

/** Esqueci a senha (Paper "Pedir link") → "Link enviado". */
export function ForgotPasswordForm() {
  const t = useTranslations('forgotPassword')
  const tAuth = useTranslations('auth')
  const tCommon = useTranslations('common')
  const fieldMessage = useFieldMessage()
  const forgot = useForgotPassword()
  // e-mail do pedido aceito; reenviar não volta ao formulário
  const [sentTo, setSentTo] = useState<string | null>(null)

  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  })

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
        {bannerError ? <FormAlert>{bannerError}</FormAlert> : null}
        <AuthResult
          icon="mail"
          title={t('sent.title')}
          description={t('sent.description', { email: sentTo })}
        >
          <Button size="xl" asChild>
            <Link href="/sign-in">{t('sent.backToSignIn')}</Link>
          </Button>
          <Button
            size="xl"
            variant="outline"
            onClick={resend}
            disabled={forgot.isPending}
          >
            {forgot.isPending ? (
              <Spinner aria-hidden="true" role="presentation" />
            ) : null}
            {t('sent.resend')}
          </Button>
        </AuthResult>
      </div>
    )
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-7">
      <AuthHeader title={t('title')} description={t('description')} />

      {bannerError ? <FormAlert>{bannerError}</FormAlert> : null}

      <Controller
        name="email"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor={EMAIL_ID}>{tAuth('fields.email')}</FieldLabel>
            <Input
              {...field}
              id={EMAIL_ID}
              size="lg"
              type="email"
              autoComplete="email"
              inputMode="email"
              spellCheck={false}
              placeholder={tAuth('fields.emailPlaceholder')}
              aria-invalid={fieldState.invalid || undefined}
              aria-describedby={
                fieldState.invalid ? `${EMAIL_ID}-error` : undefined
              }
            />
            <FieldError id={`${EMAIL_ID}-error`}>
              {fieldMessage(fieldState.error)}
            </FieldError>
          </Field>
        )}
      />

      <div className="flex flex-col gap-4">
        <Button
          size="xl"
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
        </Button>
        <AuthFooterLink
          prompt={t('remembered')}
          label={t('signIn')}
          href="/sign-in"
        />
      </div>
    </form>
  )
}
