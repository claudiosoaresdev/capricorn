'use client'

import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'

import { AuthHeader } from '@/components/auth/auth-header'
import { AuthTextButton } from '@/components/auth/auth-text-link'
import { CodeInput } from '@/components/auth/code-input'
import { LoginCodeErrorBanner } from '@/components/auth/login-code-error-banner'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useCooldown } from '@/hooks/use-cooldown'
import { useFieldMessage } from '@/hooks/use-field-message'
import { useRequestLoginCode } from '@/hooks/use-request-login-code'
import { useVerifyLoginCode } from '@/hooks/use-verify-login-code'
import { useRouter } from '@/i18n/navigation'
import { errorCodeOf } from '@/lib/api/errors'
import { withNext } from '@/lib/auth/paths'
import { type LoginCodeInput, loginCodeSchema } from '@/lib/validation/auth'
import { useUiStore } from '@/stores/ui-store'

const CODE_ID = 'login-code'
/** O Paper conta 60 s até liberar o "Reenviar". */
const RESEND_COOLDOWN_SECONDS = 60

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

type VerifyCodeFormProps = {
  /** Caminho interno para onde ir depois de entrar (já validado). */
  next: string | null
}

/**
 * Digitar o código do e-mail (Paper AUTH-12 "Digitar código"). O e-mail vem
 * do store de UI; aberta direto (sem e-mail), a tela volta para o pedido.
 */
export function VerifyCodeForm({ next }: VerifyCodeFormProps) {
  const router = useRouter()
  // o e-mail de quando a tela abriu: esquecê-lo ao entrar não volta ao pedido
  const [email] = useState(() => useUiStore.getState().pendingEmail)

  useEffect(() => {
    if (!email) router.replace(withNext('/sign-in/code', next))
  }, [email, next, router])

  return email ? <CodeStep email={email} next={next} /> : null
}

function CodeStep({ email, next }: { email: string; next: string | null }) {
  const t = useTranslations('loginCode.verify')
  const fieldMessage = useFieldMessage()
  const router = useRouter()
  const verify = useVerifyLoginCode()
  const requestCode = useRequestLoginCode()
  const setPendingEmail = useUiStore((state) => state.setPendingEmail)
  const cooldown = useCooldown(RESEND_COOLDOWN_SECONDS)

  const form = useForm<LoginCodeInput>({
    resolver: zodResolver(loginCodeSchema),
    defaultValues: { code: '' },
  })

  const onSubmit = form.handleSubmit(({ code }) =>
    verify.mutate(
      { email, code },
      {
        onSuccess: (outcome) => {
          setPendingEmail(null)
          if (outcome === 'mfa-required') {
            router.push(withNext('/sign-in/two-factor', next))
          } else {
            router.replace(next ?? '/')
          }
        },
      },
    ),
  )

  const resend = () =>
    requestCode.mutate(
      { email },
      {
        onSuccess: () => {
          cooldown.restart()
          verify.reset()
          form.reset()
          toast.success(t('resent'))
        },
      },
    )

  const invalidCode =
    verify.error !== null && errorCodeOf(verify.error) === 'invalid_code'
  // invalid_code fica no campo; o resto (429, rede…) no aviso
  const bannerError = (!invalidCode && verify.error) || requestCode.error
  const busy = verify.isPending || verify.isSuccess

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-7">
      <AuthHeader
        title={t('title')}
        description={t('description', { email })}
      />

      {bannerError ? <LoginCodeErrorBanner error={bannerError} /> : null}

      <Controller
        control={form.control}
        name="code"
        render={({ field, fieldState }) => (
          <CodeInput
            id={CODE_ID}
            label={t('codeLabel')}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={
              fieldMessage(fieldState.error) ??
              (invalidCode ? t('invalidCode') : undefined)
            }
          />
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
        <p className="flex flex-wrap items-center justify-center gap-1.5 text-sm text-text-muted">
          {t('notArrived')}
          {cooldown.secondsLeft > 0 ? (
            <span className="font-semibold tabular-nums">
              {t('resendIn', {
                time: formatCountdown(cooldown.secondsLeft),
              })}
            </span>
          ) : (
            <AuthTextButton disabled={requestCode.isPending} onClick={resend}>
              {requestCode.isPending ? t('resending') : t('resend')}
            </AuthTextButton>
          )}
        </p>
      </div>
    </form>
  )
}
