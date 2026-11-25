'use client'

import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'

import { AuthButton } from '@/components/auth/auth-button'
import { AuthField } from '@/components/auth/auth-field'
import { AuthFooterLink } from '@/components/auth/auth-footer-link'
import { AuthHeader } from '@/components/auth/auth-header'
import { AuthInput } from '@/components/auth/auth-input'
import { AuthTextLink } from '@/components/auth/auth-text-link'
import { FormBanner } from '@/components/auth/form-banner'
import { PasswordInput } from '@/components/auth/password-input'
import { Spinner } from '@/components/ui/spinner'
import { useLogin } from '@/hooks/use-login'
import { useRouter } from '@/i18n/navigation'
import {
  errorCodeOf,
  errorMessageKey,
  retryAfterSeconds,
} from '@/lib/api/errors'
import { withNext } from '@/lib/auth/paths'
import {
  type LoginInput,
  loginSchema,
  type ValidationMessage,
} from '@/lib/validation/auth'

const EMAIL_ID = 'login-email'
const PASSWORD_ID = 'login-password'

/** Motivo (`?reason=`) com que o app mandou a pessoa entrar de novo. */
const REASON_NOTICE: Record<string, 'expired' | 'ended'> = {
  session_expired: 'expired',
  session_revoked: 'ended',
  refresh_reuse: 'ended',
  invalid_token: 'ended',
}

type LoginFormProps = {
  /** Caminho interno para onde ir depois de entrar (já validado). */
  next: string | null
  reason: string | null
}

/** Entrar (Paper AUTH-02): e-mail e senha; com 2FA segue para duas etapas. */
export function LoginForm({ next, reason }: LoginFormProps) {
  const t = useTranslations('login')
  const tAuth = useTranslations('auth')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const login = useLogin()
  // 429: segundos do Retry-After enquanto o botão fica travado
  const [blockedFor, setBlockedFor] = useState<number | null>(null)

  useEffect(() => {
    if (blockedFor === null) return
    const timer = setTimeout(() => setBlockedFor(null), blockedFor * 1000)
    return () => clearTimeout(timer)
  }, [blockedFor])

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })
  const fieldError = (name: keyof LoginInput) => {
    const message = form.formState.errors[name]?.message
    return message
      ? tAuth(`validation.${message as ValidationMessage}`)
      : undefined
  }
  const emailError = fieldError('email')
  const passwordError = fieldError('password')

  const onSubmit = form.handleSubmit((input) =>
    login.mutate(input, {
      onSuccess: (outcome) => {
        if (outcome === 'mfa-required') {
          router.push(withNext('/sign-in/two-factor', next))
        } else {
          router.replace(next ?? '/')
        }
      },
      onError: (error) => {
        if (errorCodeOf(error) === 'rate_limited') {
          setBlockedFor(retryAfterSeconds(error))
        }
      },
    }),
  )

  const errorCode = login.error ? errorCodeOf(login.error) : null
  const wrongCredentials = errorCode === 'invalid_credentials'

  let banner: React.ReactNode = null
  if (login.error && errorCode === 'rate_limited') {
    const seconds = retryAfterSeconds(login.error)
    banner = (
      <FormBanner title={t('rateLimited.title')}>
        {seconds !== null
          ? t('rateLimited.description', {
              minutes: Math.max(1, Math.ceil(seconds / 60)),
            })
          : tCommon('errors.rate_limited')}
      </FormBanner>
    )
  } else if (login.error) {
    banner = <FormBanner>{tCommon(errorMessageKey(login.error))}</FormBanner>
  } else if (reason && REASON_NOTICE[reason]) {
    const notice = REASON_NOTICE[reason]
    banner = (
      <FormBanner title={t(`reason.${notice}.title`)}>
        {t(`reason.${notice}.description`)}
      </FormBanner>
    )
  }

  const busy = login.isPending || login.isSuccess

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-7">
      <AuthHeader title={t('title')} description={t('description')} />

      {banner}

      <div className="flex flex-col gap-4">
        <AuthField
          id={EMAIL_ID}
          label={tAuth('fields.email')}
          error={emailError}
        >
          <AuthInput
            id={EMAIL_ID}
            type="email"
            autoComplete="username"
            inputMode="email"
            spellCheck={false}
            placeholder={tAuth('fields.emailPlaceholder')}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? `${EMAIL_ID}-error` : undefined}
            {...form.register('email')}
          />
        </AuthField>

        <AuthField
          id={PASSWORD_ID}
          label={tAuth('fields.password')}
          labelAside={
            <AuthTextLink href="/forgot-password">
              {t('forgotPassword')}
            </AuthTextLink>
          }
          error={passwordError}
        >
          <PasswordInput
            id={PASSWORD_ID}
            autoComplete="current-password"
            aria-invalid={passwordError || wrongCredentials ? true : undefined}
            aria-describedby={
              passwordError ? `${PASSWORD_ID}-error` : undefined
            }
            {...form.register('password')}
          />
        </AuthField>
      </div>

      <div className="flex flex-col gap-4">
        <AuthButton
          type="submit"
          className="w-full"
          disabled={busy || blockedFor !== null}
        >
          {busy ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('submitting')}
            </>
          ) : (
            t('submit')
          )}
        </AuthButton>
        <p className="text-center">
          <AuthTextLink href={withNext('/sign-in/code', next)}>
            {t('withCode')}
          </AuthTextLink>
        </p>
        <AuthFooterLink
          prompt={t('newHere')}
          label={t('signUp')}
          href="/sign-up"
        />
      </div>
    </form>
  )
}
