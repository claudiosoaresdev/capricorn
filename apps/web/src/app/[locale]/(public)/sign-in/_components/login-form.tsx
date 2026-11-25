'use client'

import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { MailIcon } from 'lucide-react'

import { AuthFooterLink } from '@/components/auth/auth-footer-link'
import { AuthHeader } from '@/components/auth/auth-header'
import { AuthTextLink } from '@/components/auth/auth-text-link'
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
import { useLogin } from '@/hooks/use-login'
import { Link, useRouter } from '@/i18n/navigation'
import {
  errorCodeOf,
  errorMessageKey,
  retryAfterSeconds,
} from '@/lib/api/errors'
import { withNext } from '@/lib/auth/paths'
import { type LoginInput, loginSchema } from '@/lib/validation/auth'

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
  const fieldMessage = useFieldMessage()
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
      <FormAlert title={t('rateLimited.title')}>
        {seconds !== null
          ? t('rateLimited.description', {
              minutes: Math.max(1, Math.ceil(seconds / 60)),
            })
          : tCommon('errors.rate_limited')}
      </FormAlert>
    )
  } else if (login.error) {
    banner = <FormAlert>{tCommon(errorMessageKey(login.error))}</FormAlert>
  } else if (reason && REASON_NOTICE[reason]) {
    const notice = REASON_NOTICE[reason]
    banner = (
      <FormAlert title={t(`reason.${notice}.title`)}>
        {t(`reason.${notice}.description`)}
      </FormAlert>
    )
  }

  const busy = login.isPending || login.isSuccess

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-7">
      <AuthHeader title={t('title')} description={t('description')} />

      {banner}

      <FieldGroup className="gap-4">
        <Controller
          name="email"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={EMAIL_ID}>
                {tAuth('fields.email')}
              </FieldLabel>
              <Input
                {...field}
                id={EMAIL_ID}
                size="lg"
                type="email"
                autoComplete="username"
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

        <Controller
          name="password"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={PASSWORD_ID}>
                {tAuth('fields.password')}
              </FieldLabel>
              <PasswordInput
                {...field}
                id={PASSWORD_ID}
                autoComplete="current-password"
                placeholder={tAuth('fields.passwordPlaceholder')}
                aria-invalid={
                  fieldState.invalid || wrongCredentials || undefined
                }
                aria-describedby={
                  fieldState.invalid ? `${PASSWORD_ID}-error` : undefined
                }
              />
              <FieldError id={`${PASSWORD_ID}-error`}>
                {fieldMessage(fieldState.error)}
              </FieldError>
              {/* o Field estica os filhos: o div ocupa a linha e o link vai à direita */}
              <div className="flex justify-end">
                <AuthTextLink href="/forgot-password">
                  {t('forgotPassword')}
                </AuthTextLink>
              </div>
            </Field>
          )}
        />
      </FieldGroup>

      <div className="flex flex-col gap-4">
        <Button
          size="xl"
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
        </Button>
        <Button size="xl" variant="outline" className="w-full" asChild>
          <Link href={withNext('/sign-in/code', next)}>
            <MailIcon aria-hidden="true" />
            {t('withCode')}
          </Link>
        </Button>
        <AuthFooterLink
          prompt={t('newHere')}
          label={t('signUp')}
          href="/sign-up"
        />
      </div>
    </form>
  )
}
