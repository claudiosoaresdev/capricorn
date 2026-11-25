'use client'

import { useForm, useWatch } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { AuthField } from '@/components/auth/auth-field'
import { PasswordHint } from '@/components/auth/password-hint'
import { PasswordInput } from '@/components/auth/password-input'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useChangePassword } from '@/hooks/use-change-password'
import { useSessions } from '@/hooks/use-sessions'
import { useRouter } from '@/i18n/navigation'
import { errorCodeOf } from '@/lib/api/errors'
import {
  type ChangePasswordInput,
  changePasswordSchema,
} from '@/lib/validation/account'
import { apiPasswordError, type ValidationMessage } from '@/lib/validation/auth'

import { SettingsHeader } from '../../_components/settings-header'

const CURRENT_ID = 'change-password-current'
const NEW_ID = 'change-password-new'
const HINT_ID = 'change-password-new-hint'

/** Erros que viram mensagem no campo, não no aviso geral. */
function isFieldError(error: unknown): boolean {
  return (
    errorCodeOf(error) === 'invalid_credentials' ||
    apiPasswordError(error) !== null
  )
}

/** Configurações › Senha (Paper AUTH-07). */
export function ChangePasswordForm() {
  const t = useTranslations('settings.password')
  const tAuth = useTranslations('auth')
  const router = useRouter()
  const change = useChangePassword()
  const sessions = useSessions()
  const others = sessions.data?.filter((session) => !session.current).length

  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  })
  const newPassword = useWatch({ control: form.control, name: 'newPassword' })
  const { errors } = form.formState
  const message = (key?: string) =>
    key ? tAuth(`validation.${key as ValidationMessage}`) : undefined
  const currentError =
    errors.currentPassword?.type === 'server'
      ? errors.currentPassword.message
      : message(errors.currentPassword?.message)

  const onSubmit = form.handleSubmit((input) =>
    change.mutate(input, {
      onSuccess: ({ revoked }) => {
        form.reset()
        // solta a mutação (e as senhas nas variáveis) do cache
        change.reset()
        toast.success(t('success', { count: revoked }), {
          action: {
            label: t('viewDevices'),
            onClick: () => router.push('/configuracoes/aparelhos'),
          },
        })
      },
      onError: (error) => {
        if (errorCodeOf(error) === 'invalid_credentials') {
          form.setError('currentPassword', {
            type: 'server',
            message: t('invalidCurrent'),
          })
        }
        const passwordMessage = apiPasswordError(error)
        if (passwordMessage) {
          form.setError('newPassword', { message: passwordMessage })
        }
      },
    }),
  )

  return (
    <section className="flex flex-col gap-6" aria-labelledby="password-title">
      <SettingsHeader
        id="password-title"
        title={t('title')}
        description={t('description')}
        level={2}
      />
      <form
        noValidate
        onSubmit={onSubmit}
        className="flex w-full max-w-[380px] flex-col gap-4"
      >
        {change.isError && !isFieldError(change.error) ? (
          <ApiErrorBanner error={change.error} />
        ) : null}

        <AuthField id={CURRENT_ID} label={t('current')} error={currentError}>
          <PasswordInput
            id={CURRENT_ID}
            autoComplete="current-password"
            aria-invalid={currentError ? true : undefined}
            aria-describedby={currentError ? `${CURRENT_ID}-error` : undefined}
            {...form.register('currentPassword')}
          />
        </AuthField>

        <AuthField
          id={NEW_ID}
          label={t('new')}
          error={message(errors.newPassword?.message)}
          hint={<PasswordHint id={HINT_ID} password={newPassword} />}
        >
          <PasswordInput
            id={NEW_ID}
            autoComplete="new-password"
            aria-invalid={errors.newPassword ? true : undefined}
            aria-describedby={errors.newPassword ? `${NEW_ID}-error` : HINT_ID}
            {...form.register('newPassword')}
          />
        </AuthField>

        {others !== undefined ? (
          <p className="text-sm text-text-muted">
            {t('othersWillLeave', { count: others })}
          </p>
        ) : null}

        <Button
          type="submit"
          disabled={change.isPending}
          className="h-10 self-start bg-primary px-4 font-semibold text-on-primary hover:bg-primary-hover"
        >
          {change.isPending ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('submitting')}
            </>
          ) : (
            t('submit')
          )}
        </Button>
      </form>
    </section>
  )
}
