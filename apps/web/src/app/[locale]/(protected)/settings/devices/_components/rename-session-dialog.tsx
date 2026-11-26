'use client'

import { Controller, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { useFieldMessage } from '@/hooks/use-field-message'
import { useRenameSession } from '@/hooks/use-sessions'
import type { DeviceSession } from '@/lib/api/types'
import {
  DEVICE_NAME_MAX_CHARS,
  type RenameSessionInput,
  renameSessionSchema,
} from '@/lib/validation/account'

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
  const fieldMessage = useFieldMessage()
  const rename = useRenameSession()
  const form = useForm<RenameSessionInput>({
    resolver: zodResolver(renameSessionSchema),
    defaultValues: { deviceName: session.deviceName },
  })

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
      <Controller
        name="deviceName"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor={FIELD_ID}>{t('label')}</FieldLabel>
            <Input
              {...field}
              id={FIELD_ID}
              size="lg"
              maxLength={DEVICE_NAME_MAX_CHARS * 2}
              autoComplete="off"
              autoFocus
              aria-invalid={fieldState.invalid || undefined}
              aria-describedby={
                fieldState.invalid ? `${FIELD_ID}-error` : undefined
              }
            />
            <FieldError id={`${FIELD_ID}-error`}>
              {fieldMessage(fieldState.error)}
            </FieldError>
          </Field>
        )}
      />
      <DialogFooter className="mx-0 mb-0 rounded-none border-t-0 bg-transparent p-0">
        <Button type="button" variant="outline" size="xl" onClick={onClose}>
          {t('cancel')}
        </Button>
        <Button type="submit" size="xl" disabled={rename.isPending}>
          {rename.isPending ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('submitting')}
            </>
          ) : (
            t('submit')
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}
