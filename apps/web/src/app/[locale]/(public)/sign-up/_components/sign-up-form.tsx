'use client'

import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'

import { AuthFooterLink } from '@/components/auth/auth-footer-link'
import { AuthHeader } from '@/components/auth/auth-header'
import { AuthResult } from '@/components/auth/auth-result'
import { PasswordHint } from '@/components/auth/password-hint'
import { PasswordInput } from '@/components/auth/password-input'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useFieldMessage } from '@/hooks/use-field-message'
import { useSignUp } from '@/hooks/use-sign-up'
import { Link } from '@/i18n/navigation'
import { errorMessageKey } from '@/lib/api/errors'
import {
  apiPasswordError,
  type SignUpFormInput,
  signUpSchema,
} from '@/lib/validation/auth'

const ids = {
  name: 'sign-up-name',
  email: 'sign-up-email',
  password: 'sign-up-password',
  confirmPassword: 'sign-up-confirm-password',
  passwordHint: 'sign-up-password-hint',
}

/** Cadastro (Paper "Criar conta · 1440") → "Confira seu e-mail". */
export function SignUpForm() {
  const t = useTranslations('signUp')
  const tAuth = useTranslations('auth')
  const tCommon = useTranslations('common')
  const fieldMessage = useFieldMessage()
  const signUp = useSignUp()
  // só o e-mail segue para a tela de sucesso; a mutação (com a senha) é solta
  const [sentTo, setSentTo] = useState<string | null>(null)

  const form = useForm<SignUpFormInput>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  })
  const password = useWatch({ control: form.control, name: 'password' })

  // a confirmação da senha fica na tela: a API recebe nome, e-mail e senha
  const onSubmit = form.handleSubmit(
    ({ confirmPassword: _confirm, ...input }) =>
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
        <Button size="xl" asChild>
          <Link href="/sign-in">{t('sent.signIn')}</Link>
        </Button>
        <Button size="xl" variant="outline" onClick={() => setSentTo(null)}>
          {t('sent.changeEmail')}
        </Button>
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

      {bannerError ? <FormAlert>{bannerError}</FormAlert> : null}

      <FieldGroup className="gap-4">
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={ids.name}>{tAuth('fields.name')}</FieldLabel>
              <Input
                {...field}
                id={ids.name}
                size="lg"
                autoComplete="name"
                placeholder={tAuth('fields.namePlaceholder')}
                aria-invalid={fieldState.invalid || undefined}
                aria-describedby={
                  fieldState.invalid ? `${ids.name}-error` : undefined
                }
              />
              <FieldError id={`${ids.name}-error`}>
                {fieldMessage(fieldState.error)}
              </FieldError>
            </Field>
          )}
        />

        <Controller
          name="email"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={ids.email}>
                {tAuth('fields.email')}
              </FieldLabel>
              <Input
                {...field}
                id={ids.email}
                size="lg"
                type="email"
                autoComplete="email"
                inputMode="email"
                spellCheck={false}
                placeholder={tAuth('fields.emailPlaceholder')}
                aria-invalid={fieldState.invalid || undefined}
                aria-describedby={
                  fieldState.invalid ? `${ids.email}-error` : undefined
                }
              />
              <FieldError id={`${ids.email}-error`}>
                {fieldMessage(fieldState.error)}
              </FieldError>
            </Field>
          )}
        />

        <Controller
          name="password"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={ids.password}>
                {tAuth('fields.password')}
              </FieldLabel>
              <PasswordInput
                {...field}
                id={ids.password}
                autoComplete="new-password"
                placeholder={tAuth('fields.passwordPlaceholder')}
                aria-invalid={fieldState.invalid || undefined}
                aria-describedby={
                  fieldState.invalid
                    ? `${ids.password}-error`
                    : ids.passwordHint
                }
              />
              <FieldError id={`${ids.password}-error`}>
                {fieldMessage(fieldState.error)}
              </FieldError>
              {fieldState.invalid ? null : (
                <PasswordHint id={ids.passwordHint} password={password} />
              )}
            </Field>
          )}
        />
        <Controller
          name="confirmPassword"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={ids.confirmPassword}>
                {tAuth('fields.confirmPassword')}
              </FieldLabel>
              <PasswordInput
                {...field}
                id={ids.confirmPassword}
                autoComplete="new-password"
                placeholder={tAuth('fields.passwordPlaceholder')}
                aria-invalid={fieldState.invalid || undefined}
                aria-describedby={
                  fieldState.invalid
                    ? `${ids.confirmPassword}-error`
                    : undefined
                }
              />
              <FieldError id={`${ids.confirmPassword}-error`}>
                {fieldMessage(fieldState.error)}
              </FieldError>
            </Field>
          )}
        />
      </FieldGroup>

      <div className="flex flex-col gap-4">
        <Button
          size="xl"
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
        </Button>
        <AuthFooterLink
          prompt={t('haveAccount')}
          label={t('signIn')}
          href="/sign-in"
        />
      </div>
    </form>
  )
}
