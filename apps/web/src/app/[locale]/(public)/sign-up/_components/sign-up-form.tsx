'use client'

import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'

import { AuthButton } from '@/components/auth/auth-button'
import { AuthField } from '@/components/auth/auth-field'
import { AuthFooterLink } from '@/components/auth/auth-footer-link'
import { AuthHeader } from '@/components/auth/auth-header'
import { AuthInput } from '@/components/auth/auth-input'
import { AuthResult } from '@/components/auth/auth-result'
import { FormBanner } from '@/components/auth/form-banner'
import { PasswordHint } from '@/components/auth/password-hint'
import { PasswordInput } from '@/components/auth/password-input'
import { Spinner } from '@/components/ui/spinner'
import { useSignUp } from '@/hooks/use-sign-up'
import { Link } from '@/i18n/navigation'
import { errorMessageKey } from '@/lib/api/errors'
import {
  apiPasswordError,
  type SignUpInput,
  signUpSchema,
  type ValidationMessage,
} from '@/lib/validation/auth'

const ids = {
  name: 'sign-up-name',
  email: 'sign-up-email',
  password: 'sign-up-password',
  passwordHint: 'sign-up-password-hint',
}

/** Cadastro (Paper "Criar conta · 1440") → "Confira seu e-mail". */
export function SignUpForm() {
  const t = useTranslations('signUp')
  const tAuth = useTranslations('auth')
  const tCommon = useTranslations('common')
  const signUp = useSignUp()
  // só o e-mail segue para a tela de sucesso; a mutação (com a senha) é solta
  const [sentTo, setSentTo] = useState<string | null>(null)

  const form = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { name: '', email: '', password: '' },
  })
  const { errors } = form.formState
  const password = useWatch({ control: form.control, name: 'password' })

  const fieldError = (message?: string) =>
    message ? tAuth(`validation.${message as ValidationMessage}`) : undefined

  const onSubmit = form.handleSubmit((input) =>
    signUp.mutate(input, {
      onSuccess: () => {
        setSentTo(input.email)
        signUp.reset()
      },
      onError: (error) => {
        const message = apiPasswordError(error)
        if (message) form.setError('password', { message })
      },
    }),
  )

  if (sentTo) {
    return (
      <AuthResult
        icon="mail"
        title={t('sent.title')}
        description={t('sent.description', { email: sentTo })}
      >
        <AuthButton asChild>
          <Link href="/sign-in">{t('sent.signIn')}</Link>
        </AuthButton>
        <AuthButton tone="secondary" onClick={() => setSentTo(null)}>
          {t('sent.changeEmail')}
        </AuthButton>
      </AuthResult>
    )
  }

  const bannerError =
    signUp.error && !apiPasswordError(signUp.error)
      ? tCommon(errorMessageKey(signUp.error))
      : null

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-7">
      <AuthHeader
        eyebrow={t('eyebrow')}
        title={t('title')}
        description={t('description')}
      />

      {bannerError ? <FormBanner>{bannerError}</FormBanner> : null}

      <div className="flex flex-col gap-4">
        <AuthField
          id={ids.name}
          label={tAuth('fields.name')}
          error={fieldError(errors.name?.message)}
        >
          <AuthInput
            id={ids.name}
            autoComplete="name"
            placeholder={tAuth('fields.namePlaceholder')}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? `${ids.name}-error` : undefined}
            {...form.register('name')}
          />
        </AuthField>

        <AuthField
          id={ids.email}
          label={tAuth('fields.email')}
          error={fieldError(errors.email?.message)}
        >
          <AuthInput
            id={ids.email}
            type="email"
            autoComplete="email"
            inputMode="email"
            spellCheck={false}
            placeholder={tAuth('fields.emailPlaceholder')}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? `${ids.email}-error` : undefined}
            {...form.register('email')}
          />
        </AuthField>

        <AuthField
          id={ids.password}
          label={tAuth('fields.password')}
          error={fieldError(errors.password?.message)}
          hint={<PasswordHint id={ids.passwordHint} password={password} />}
        >
          <PasswordInput
            id={ids.password}
            autoComplete="new-password"
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={
              errors.password ? `${ids.password}-error` : ids.passwordHint
            }
            {...form.register('password')}
          />
        </AuthField>
      </div>

      <div className="flex flex-col gap-4">
        <AuthButton
          type="submit"
          className="w-full"
          disabled={signUp.isPending}
        >
          {signUp.isPending ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('submitting')}
            </>
          ) : (
            t('submit')
          )}
        </AuthButton>
        <AuthFooterLink
          prompt={t('haveAccount')}
          label={t('signIn')}
          href="/sign-in"
        />
      </div>
    </form>
  )
}
