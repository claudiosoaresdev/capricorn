'use client'

import { Controller, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'

import { AuthField } from '@/components/auth/auth-field'
import { CodeInput } from '@/components/auth/code-input'
import { PasswordInput } from '@/components/auth/password-input'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { useDisableTwoFactor } from '@/hooks/use-two-factor'
import { errorCodeOf } from '@/lib/api/errors'
import {
  type DisableTwoFactorInput,
  disableTwoFactorSchema,
} from '@/lib/validation/account'
import type { ValidationMessage } from '@/lib/validation/auth'

import {
  StepActions,
  StepHeader,
  TwoFactorErrorBanner,
} from './two-factor-dialog-parts'

const PASSWORD_ID = 'two-factor-disable-password'
const CODE_ID = 'two-factor-disable-code'

/** "Desligar a verificação em duas etapas?" (senha atual + código do app). */
export function DisableTwoFactorDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent showCloseButton={false} className="gap-5 p-6 sm:max-w-md">
        <DisableForm onClose={onClose} />
      </DialogContent>
    </Dialog>
  )
}

function DisableForm({ onClose }: { onClose: () => void }) {
  const t = useTranslations('settings.twoFactor')
  const tAuth = useTranslations('auth')
  const disable = useDisableTwoFactor()
  const form = useForm<DisableTwoFactorInput>({
    resolver: zodResolver(disableTwoFactorSchema),
    defaultValues: { currentPassword: '', code: '' },
  })
  const { errors } = form.formState
  const apiCode = errorCodeOf(disable.error)
  const message = (key?: string) =>
    key ? tAuth(`validation.${key as ValidationMessage}`) : undefined
  const passwordError =
    apiCode === 'invalid_credentials'
      ? t('invalidPassword')
      : message(errors.currentPassword?.message)
  const codeError =
    apiCode === 'invalid_code'
      ? t('invalidCode')
      : message(errors.code?.message)

  const onSubmit = form.handleSubmit((input) =>
    disable.mutate(input, {
      onSuccess: () => {
        toast.success(t('disableDialog.success'))
        onClose()
      },
    }),
  )

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      <StepHeader
        title={t('disableDialog.title')}
        description={t('disableDialog.description')}
      />
      <TwoFactorErrorBanner
        error={disable.error}
        forbiddenMessage={t('notOn')}
      />
      <AuthField
        id={PASSWORD_ID}
        label={t('disableDialog.passwordLabel')}
        error={passwordError}
      >
        <PasswordInput
          id={PASSWORD_ID}
          autoComplete="current-password"
          autoFocus
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={passwordError ? `${PASSWORD_ID}-error` : undefined}
          {...form.register('currentPassword')}
        />
      </AuthField>
      <div className="flex flex-col gap-1.5">
        <p aria-hidden="true" className="text-sm font-semibold text-text">
          {t('codeLabel')}
        </p>
        <Controller
          control={form.control}
          name="code"
          render={({ field }) => (
            <CodeInput
              id={CODE_ID}
              label={t('codeLabel')}
              value={field.value}
              onChange={(value) => {
                field.onChange(value)
                // o "Código inválido." da API some ao digitar outro
                if (apiCode === 'invalid_code') disable.reset()
              }}
              onBlur={field.onBlur}
              error={codeError}
              autoFocus={false}
            />
          )}
        />
      </div>
      <StepActions
        onCancel={onClose}
        submitLabel={t('disableDialog.confirm')}
        pendingLabel={t('disableDialog.confirming')}
        pending={disable.isPending}
        destructive
      />
    </form>
  )
}
