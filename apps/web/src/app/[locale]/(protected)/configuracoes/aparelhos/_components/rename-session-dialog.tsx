'use client'

import { useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { AuthField } from '@/components/auth/auth-field'
import { authInputClass } from '@/components/auth/auth-input'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { useRenameSession } from '@/hooks/use-sessions'
import type { DeviceSession } from '@/lib/api/types'
import {
  DEVICE_NAME_MAX_CHARS,
  type RenameSessionInput,
  renameSessionSchema,
} from '@/lib/validation/account'
import type { ValidationMessage } from '@/lib/validation/auth'

const FIELD_ID = 'rename-device-name'

/** "Renomear" um aparelho (1–40 caracteres, como a API). */
export function RenameSessionDialog({
  session,
  onClose,
}: {
  session: DeviceSession | null
  onClose: () => void
}) {
  const t = useTranslations('settings.devices.renameDialog')

  return (
    <Dialog open={session !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent showCloseButton={false} className="gap-5 p-6 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold tracking-tight">
            {t('title')}
          </DialogTitle>
          <DialogDescription className="text-base text-text-muted">
            {t('description')}
          </DialogDescription>
        </DialogHeader>
        {session ? (
          <RenameForm key={session.id} session={session} onClose={onClose} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function RenameForm({
  session,
  onClose,
}: {
  session: DeviceSession
  onClose: () => void
}) {
  const t = useTranslations('settings.devices.renameDialog')
  const tAuth = useTranslations('auth')
  const rename = useRenameSession()
  const form = useForm<RenameSessionInput>({
    resolver: zodResolver(renameSessionSchema),
    defaultValues: { deviceName: session.deviceName },
  })
  const error = form.formState.errors.deviceName?.message

  const onSubmit = form.handleSubmit(({ deviceName }) =>
    rename.mutate(
      { id: session.id, deviceName },
      {
        onSuccess: () => {
          toast.success(t('success'))
          onClose()
        },
      },
    ),
  )

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      {rename.isError ? <ApiErrorBanner error={rename.error} /> : null}
      <AuthField
        id={FIELD_ID}
        label={t('label')}
        error={
          error ? tAuth(`validation.${error as ValidationMessage}`) : undefined
        }
      >
        <input
          id={FIELD_ID}
          className={authInputClass}
          maxLength={DEVICE_NAME_MAX_CHARS * 2}
          autoComplete="off"
          autoFocus
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${FIELD_ID}-error` : undefined}
          {...form.register('deviceName')}
        />
      </AuthField>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          className="h-10 font-semibold"
        >
          {t('cancel')}
        </Button>
        <Button
          type="submit"
          disabled={rename.isPending}
          className="h-10 font-semibold"
        >
          {rename.isPending ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('submitting')}
            </>
          ) : (
            t('submit')
          )}
        </Button>
      </div>
    </form>
  )
}
