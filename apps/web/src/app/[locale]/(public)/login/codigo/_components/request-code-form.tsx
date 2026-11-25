'use client'

import { useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'

import { AuthButton } from '@/components/auth/auth-button'
import { AuthField } from '@/components/auth/auth-field'
import { AuthFooterLink } from '@/components/auth/auth-footer-link'
import { AuthHeader } from '@/components/auth/auth-header'
import { AuthInput } from '@/components/auth/auth-input'
import { LoginCodeErrorBanner } from '@/components/auth/login-code-error-banner'
import { Spinner } from '@/components/ui/spinner'
import { useRequestLoginCode } from '@/hooks/use-request-login-code'
import { useRouter } from '@/i18n/navigation'
import { withNext } from '@/lib/session/paths'
import {
  type RequestLoginCodeInput,
  requestLoginCodeSchema,
  type ValidationMessage,
} from '@/lib/validation/auth'
import { useUiStore } from '@/stores/ui-store'

const EMAIL_ID = 'login-code-email'

type RequestCodeFormProps = {
  /** Caminho interno para onde ir depois de entrar (já validado). */
  next: string | null
}

/**
 * Entrar com código (Paper AUTH-12 "Pedir código"): o e-mail fica no store de
 * UI (não na URL) para a tela de digitar o código.
 */
export function RequestCodeForm({ next }: RequestCodeFormProps) {
  const t = useTranslations('loginCode.request')
  const tAuth = useTranslations('auth')
  const router = useRouter()
  const requestCode = useRequestLoginCode()
  const pendingEmail = useUiStore((state) => state.pendingEmail)
  const setPendingEmail = useUiStore((state) => state.setPendingEmail)

  const form = useForm<RequestLoginCodeInput>({
    resolver: zodResolver(requestLoginCodeSchema),
    defaultValues: { email: pendingEmail ?? '' },
  })
  const validation = form.formState.errors.email?.message
  const emailError = validation
    ? tAuth(`validation.${validation as ValidationMessage}`)
    : undefined

  const onSubmit = form.handleSubmit((input) =>
    requestCode.mutate(input, {
      onSuccess: () => {
        setPendingEmail(input.email)
        router.push(withNext('/login/codigo/verificar', next))
      },
    }),
  )

  const busy = requestCode.isPending || requestCode.isSuccess

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-7">
      <AuthHeader title={t('title')} description={t('description')} />

      {requestCode.error ? (
        <LoginCodeErrorBanner error={requestCode.error} />
      ) : null}

      <AuthField id={EMAIL_ID} label={tAuth('fields.email')} error={emailError}>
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

      <div className="flex flex-col gap-4">
        <AuthButton type="submit" className="w-full" disabled={busy}>
          {busy ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('submitting')}
            </>
          ) : (
            t('submit')
          )}
        </AuthButton>
        <AuthFooterLink
          prompt={t('preferPassword')}
          label={t('withPassword')}
          href={withNext('/login', next)}
        />
      </div>
    </form>
  )
}
