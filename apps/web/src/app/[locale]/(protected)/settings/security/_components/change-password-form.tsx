'use client'

import {
  Controller,
  type FieldError as FormFieldError,
  useForm,
  useWatch,
} from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { PasswordHint } from '@/components/auth/password-hint'
import { PasswordInput } from '@/components/auth/password-input'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { useChangePassword } from '@/hooks/use-change-password'
import { useFieldMessage } from '@/hooks/use-field-message'
import { useSessions } from '@/hooks/use-sessions'
import { useRouter } from '@/i18n/navigation'
import { errorCodeOf } from '@/lib/api/errors'
import {
  type ChangePasswordInput,
  changePasswordSchema,
} from '@/lib/validation/account'
import { apiPasswordError } from '@/lib/validation/auth'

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
  const fieldMessage = useFieldMessage()
  const router = useRouter()
  const change = useChangePassword()
  const sessions = useSessions()
  const others = sessions.data?.filter((session) => !session.current).length

  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  })
  const newPassword = useWatch({ control: form.control, name: 'newPassword' })
  // erro "server" já chega traduzido; o resto é chave de `auth.validation`
  const errorText = (error: FormFieldError | undefined) =>
    error?.type === 'server' ? error.message : fieldMessage(error)

  const onSubmit = form.handleSubmit((input) =>
    change.mutate(input, {
      onSuccess: ({ revoked }) => {
        form.reset()
        // solta a mutação (e as senhas nas variáveis) do cache
        change.reset()
        toast.success(t('success', { count: revoked }), {
          action: {
            label: t('viewDevices'),
            onClick: () => router.push('/settings/devices'),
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

        <FieldGroup className="gap-4">
          <Controller
            name="currentPassword"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={CURRENT_ID}>{t('current')}</FieldLabel>
                <PasswordInput
                  {...field}
                  id={CURRENT_ID}
                  autoComplete="current-password"
                  aria-invalid={fieldState.invalid || undefined}
                  aria-describedby={
                    fieldState.invalid ? `${CURRENT_ID}-error` : undefined
                  }
                />
                <FieldError id={`${CURRENT_ID}-error`}>
                  {errorText(fieldState.error)}
                </FieldError>
              </Field>
            )}
          />

          <Controller
            name="newPassword"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={NEW_ID}>{t('new')}</FieldLabel>
                <PasswordInput
                  {...field}
                  id={NEW_ID}
                  autoComplete="new-password"
                  aria-invalid={fieldState.invalid || undefined}
                  aria-describedby={
                    fieldState.invalid ? `${NEW_ID}-error` : HINT_ID
                  }
                />
                {fieldState.invalid ? (
                  <FieldError id={`${NEW_ID}-error`}>
                    {errorText(fieldState.error)}
                  </FieldError>
                ) : (
                  <PasswordHint id={HINT_ID} password={newPassword} />
                )}
              </Field>
            )}
          />
        </FieldGroup>

        {others !== undefined ? (
          <p className="text-sm text-text-muted">
            {t('othersWillLeave', { count: others })}
          </p>
        ) : null}

        <Button
          size="xl"
          type="submit"
          disabled={change.isPending}
          className="self-start"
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
