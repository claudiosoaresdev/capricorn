'use client'

import { Controller, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'

import { AuthFooterLink } from '@/components/auth/auth-footer-link'
import { AuthHeader } from '@/components/auth/auth-header'
import { LoginCodeErrorBanner } from '@/components/auth/login-code-error-banner'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useFieldMessage } from '@/hooks/use-field-message'
import { useRequestLoginCode } from '@/hooks/use-request-login-code'
import { useRouter } from '@/i18n/navigation'
import { withNext } from '@/lib/auth/paths'
import {
  type RequestLoginCodeInput,
  requestLoginCodeSchema,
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
  const fieldMessage = useFieldMessage()
  const router = useRouter()
  const requestCode = useRequestLoginCode()
  const pendingEmail = useUiStore((state) => state.pendingEmail)
  const setPendingEmail = useUiStore((state) => state.setPendingEmail)

  const form = useForm<RequestLoginCodeInput>({
    resolver: zodResolver(requestLoginCodeSchema),
    defaultValues: { email: pendingEmail ?? '' },
  })

  const onSubmit = form.handleSubmit((input) =>
    requestCode.mutate(input, {
      onSuccess: () => {
        setPendingEmail(input.email)
        router.push(withNext('/sign-in/code/verify', next))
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

      <div className="flex flex-col gap-4">
        <Button size="xl" type="submit" className="w-full" disabled={busy}>
          {busy ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('submitting')}
            </>
          ) : (
            t('submit')
          )}
        </Button>
        <AuthFooterLink
          prompt={t('preferPassword')}
          label={t('withPassword')}
          href={withNext('/sign-in', next)}
        />
      </div>
    </form>
  )
}
