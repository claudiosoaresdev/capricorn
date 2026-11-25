'use client'

import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'

import { CodeInput } from '@/components/auth/code-input'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { useRegenerateRecoveryCodes } from '@/hooks/use-two-factor'
import { errorCodeOf } from '@/lib/api/errors'
import {
  type TwoFactorCodeInput,
  twoFactorCodeSchema,
  type ValidationMessage,
} from '@/lib/validation/auth'

import { RecoveryCodesView } from './recovery-codes-view'
import {
  StepActions,
  StepHeader,
  TwoFactorErrorBanner,
} from './two-factor-dialog-parts'

/** Gerar novos códigos de recuperação (código do app → 10 novos). */
export function RegenerateCodesDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [codes, setCodes] = useState<string[] | null>(null)
  const close = () => {
    setCodes(null)
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !codes && close()}>
      <DialogContent showCloseButton={false} className="gap-5 p-6 sm:max-w-lg">
        {codes ? (
          <NewCodes codes={codes} onDone={close} />
        ) : (
          <CodeStep onCancel={close} onDone={setCodes} />
        )}
      </DialogContent>
    </Dialog>
  )
}

const CODE_ID = 'two-factor-regenerate-code'

function CodeStep({
  onCancel,
  onDone,
}: {
  onCancel: () => void
  onDone: (codes: string[]) => void
}) {
  const t = useTranslations('settings.twoFactor')
  const tAuth = useTranslations('auth')
  const regenerate = useRegenerateRecoveryCodes()
  const form = useForm<TwoFactorCodeInput>({
    resolver: zodResolver(twoFactorCodeSchema),
    defaultValues: { code: '' },
  })
  const fieldError = form.formState.errors.code?.message
  const error =
    errorCodeOf(regenerate.error) === 'invalid_code'
      ? t('invalidCode')
      : fieldError
        ? tAuth(`validation.${fieldError as ValidationMessage}`)
        : undefined

  const onSubmit = form.handleSubmit((input) =>
    regenerate.mutate(input, {
      onSuccess: ({ recoveryCodes }) => onDone(recoveryCodes),
    }),
  )

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      <StepHeader
        title={t('regenerateDialog.title')}
        description={t('regenerateDialog.description')}
      />
      <TwoFactorErrorBanner
        error={regenerate.error}
        forbiddenMessage={t('notOn')}
      />
      <Controller
        control={form.control}
        name="code"
        render={({ field }) => (
          <CodeInput
            id={CODE_ID}
            label={t('codeLabel')}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={error}
          />
        )}
      />
      <StepActions
        onCancel={onCancel}
        submitLabel={t('regenerateDialog.confirm')}
        pendingLabel={t('regenerateDialog.confirming')}
        pending={regenerate.isPending}
      />
    </form>
  )
}

function NewCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useTranslations('settings.twoFactor.codes')
  return (
    <RecoveryCodesView
      codes={codes}
      title={t('regeneratedTitle')}
      description={t('regeneratedDescription')}
      onDone={onDone}
    />
  )
}
