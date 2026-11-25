'use client'

import { useForm, useWatch } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { isAxiosError } from 'axios'

import { AuthButton } from '@/components/auth/auth-button'
import { AuthField } from '@/components/auth/auth-field'
import { AuthHeader } from '@/components/auth/auth-header'
import { AuthInput } from '@/components/auth/auth-input'
import { AuthResult } from '@/components/auth/auth-result'
import { authTextLinkClass } from '@/components/auth/auth-text-link'
import { FormBanner } from '@/components/auth/form-banner'
import { PasswordHint } from '@/components/auth/password-hint'
import { PasswordInput } from '@/components/auth/password-input'
import { Spinner } from '@/components/ui/spinner'
import { useAcceptInvite } from '@/hooks/use-accept-invite'
import { useRouter } from '@/i18n/navigation'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import type { InvitePreview } from '@/lib/api/types'
import {
  type AcceptInviteInput,
  acceptInviteSchema,
  apiPasswordError,
  type ValidationMessage,
} from '@/lib/validation/auth'
import { useUiStore } from '@/stores/ui-store'

import { InviteExpired } from './invite-expired'
import { useSignInToAccept } from './use-sign-in-to-accept'

/** 422 da API apontando o token (formato inválido = convite que não serve). */
function isTokenIssue(error: unknown): boolean {
  if (!isAxiosError(error)) return false
  const data: unknown = error.response?.data
  if (typeof data !== 'object' || data === null || !('issues' in data)) {
    return false
  }
  const { issues } = data
  return (
    Array.isArray(issues) &&
    issues.some(
      (issue: unknown) =>
        typeof issue === 'object' &&
        issue !== null &&
        'path' in issue &&
        issue.path === 'token',
    )
  )
}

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
  const { errors } = form.formState
  const fieldError = (message: string | undefined) =>
    message ? tAuth(`validation.${message as ValidationMessage}`) : undefined

  const code = accept.error ? errorCodeOf(accept.error) : null
  if (
    code === 'invalid_token' ||
    (code === 'invalid_request' && isTokenIssue(accept.error))
  ) {
    return <InviteExpired />
  }

  if (code === 'forbidden') {
    return (
      <AuthResult
        icon="error"
        title={t('accountExists.title')}
        description={t('accountExists.description')}
      >
        <AuthButton onClick={signInToAccept}>
          {t('accountExists.action')}
        </AuthButton>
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
          const code = errorCodeOf(error)
          if (
            code === 'invalid_token' ||
            (code === 'invalid_request' && isTokenIssue(error))
          ) {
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

        {preview ? (
          <AuthField id={ids.email} label={tAuth('fields.email')}>
            <AuthInput
              id={ids.email}
              type="email"
              value={preview.email}
              readOnly
              aria-readonly="true"
              className="text-text-muted"
            />
          </AuthField>
        ) : null}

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
        <AuthButton type="submit" className="w-full" disabled={busy}>
          {busy ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('newAccount.submitting')}
            </>
          ) : (
            t('newAccount.submit')
          )}
        </AuthButton>
        <p className="flex flex-wrap justify-center gap-1.5 text-sm text-text-muted">
          {t('newAccount.haveAccount')}
          <button
            type="button"
            className={authTextLinkClass}
            onClick={signInToAccept}
          >
            {t('newAccount.signIn')}
          </button>
        </p>
      </div>
    </form>
  )
}
