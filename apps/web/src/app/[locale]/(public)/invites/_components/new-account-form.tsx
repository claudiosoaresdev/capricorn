'use client'

import { Controller, useForm, useWatch } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'

import { AuthHeader } from '@/components/auth/auth-header'
import { AuthResult } from '@/components/auth/auth-result'
import { AuthTextButton } from '@/components/auth/auth-text-link'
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
import { useAcceptInvite } from '@/hooks/use-accept-invite'
import { useFieldMessage } from '@/hooks/use-field-message'
import { useRouter } from '@/i18n/navigation'
import { errorCodeOf, errorMessageKey, isTokenIssue } from '@/lib/api/errors'
import type { InvitePreview } from '@/lib/api/types'
import {
  type AcceptInviteInput,
  acceptInviteSchema,
  apiPasswordError,
} from '@/lib/validation/auth'
import { useUiStore } from '@/stores/ui-store'

import { InviteExpired } from './invite-expired'
import { useSignInToAccept } from './use-sign-in-to-accept'

const ids = {
  email: 'invite-email',
  name: 'invite-name',
  password: 'invite-password',
  passwordHint: 'invite-password-hint',
}

/**
 * Convite sem conta (Paper AUTH-09 "Sem conta"): nome e senha criam a conta
 * (já confirmada, com o e-mail do convite) e a sessão. Se já existe conta com
 * o e-mail (403 `forbidden`), a pessoa entra para aceitar.
 */
export function NewAccountForm({
  token,
  preview,
}: {
  token: string
  /** Prévia do convite; sem ela o texto é neutro e o e-mail não aparece. */
  preview?: InvitePreview
}) {
  const t = useTranslations('invite')
  const tAuth = useTranslations('auth')
  const tCommon = useTranslations('common')
  const fieldMessage = useFieldMessage()
  const router = useRouter()
  const accept = useAcceptInvite()
  const setPendingInviteToken = useUiStore(
    (state) => state.setPendingInviteToken,
  )
  const signInToAccept = useSignInToAccept(token)

  const form = useForm<AcceptInviteInput>({
    resolver: zodResolver(acceptInviteSchema),
    defaultValues: { name: '', password: '' },
  })
  const password = useWatch({ control: form.control, name: 'password' })

  const code = accept.error ? errorCodeOf(accept.error) : null
  // token que não serve: expirado/gasto (401) ou com formato inválido (422)
  if (code === 'invalid_token' || isTokenIssue(accept.error)) {
    return <InviteExpired />
  }

  if (code === 'forbidden') {
    return (
      <AuthResult
        icon="error"
        title={t('accountExists.title')}
        description={t('accountExists.description')}
      >
        <Button size="xl" onClick={signInToAccept}>
          {t('accountExists.action')}
        </Button>
      </AuthResult>
    )
  }

  const onSubmit = form.handleSubmit((input) =>
    accept.mutate(
      { token, ...input },
      {
        onSuccess: () => {
          setPendingInviteToken(null)
          router.replace('/')
        },
        onError: (error) => {
          if (errorCodeOf(error) === 'invalid_token' || isTokenIssue(error)) {
            setPendingInviteToken(null)
          }
          const message = apiPasswordError(error)
          if (message) form.setError('password', { message })
        },
      },
    ),
  )

  const bannerError =
    accept.error && !apiPasswordError(accept.error)
      ? tCommon(errorMessageKey(accept.error))
      : null
  const busy = accept.isPending || accept.isSuccess

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-7">
      <AuthHeader
        eyebrow={
          preview
            ? t('preview.eyebrow', { company: preview.companyName })
            : t('eyebrow')
        }
        title={
          preview
            ? t('preview.newAccountTitle', { company: preview.companyName })
            : t('newAccount.title')
        }
        description={
          preview
            ? t('preview.newAccountDescription', {
                inviter: preview.inviterName,
                role: t(`roles.${preview.role}`),
              })
            : t('newAccount.description')
        }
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

        {preview ? (
          <Field>
            <FieldLabel htmlFor={ids.email}>{tAuth('fields.email')}</FieldLabel>
            <Input
              id={ids.email}
              size="lg"
              type="email"
              value={preview.email}
              readOnly
              aria-readonly="true"
              className="text-text-muted"
            />
          </Field>
        ) : null}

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
      </FieldGroup>

      <div className="flex flex-col gap-4">
        <Button size="xl" type="submit" className="w-full" disabled={busy}>
          {busy ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('newAccount.submitting')}
            </>
          ) : (
            t('newAccount.submit')
          )}
        </Button>
        <p className="flex flex-wrap items-center justify-center gap-1.5 text-sm text-text-muted">
          {t('newAccount.haveAccount')}
          <AuthTextButton onClick={signInToAccept}>
            {t('newAccount.signIn')}
          </AuthTextButton>
        </p>
      </div>
    </form>
  )
}
