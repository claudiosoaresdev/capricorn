'use client'

import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'

import { CodeInput } from '@/components/auth/code-input'
import { PasswordInput } from '@/components/auth/password-input'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { useFieldMessage } from '@/hooks/use-field-message'
import { useEnableTwoFactor, useSetupTwoFactor } from '@/hooks/use-two-factor'
import { errorCodeOf } from '@/lib/api/errors'
import type { TwoFactorSetup } from '@/lib/api/types'
import { copyText } from '@/lib/clipboard'
import { formatSecret } from '@/lib/recovery-codes'
import {
  type SetupTwoFactorInput,
  setupTwoFactorSchema,
} from '@/lib/validation/account'
import {
  type TwoFactorCodeInput,
  twoFactorCodeSchema,
} from '@/lib/validation/auth'

import { RecoveryCodesView } from './recovery-codes-view'
import {
  StepActions,
  StepHeader,
  TwoFactorErrorBanner,
} from './two-factor-dialog-parts'

type Step =
  | { name: 'password'; restarted?: boolean }
  | { name: 'scan'; setup: TwoFactorSetup }
  | { name: 'codes'; codes: string[] }

/**
 * Ligar as duas etapas (Paper AUTH-13): senha → QR e chave + código do app →
 * 10 códigos de recuperação. Nos códigos a janela só fecha em "Concluir".
 */
export function EnableTwoFactorDialog({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [step, setStep] = useState<Step>({ name: 'password' })
  const locked = step.name === 'codes'

  const close = () => {
    setStep({ name: 'password' })
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !locked && close()}>
      <DialogContent showCloseButton={false} className="gap-5 p-6 sm:max-w-lg">
        {step.name === 'password' ? (
          <PasswordStep
            restarted={step.restarted ?? false}
            onCancel={close}
            onDone={(setup) => setStep({ name: 'scan', setup })}
          />
        ) : step.name === 'scan' ? (
          <ScanStep
            setup={step.setup}
            onCancel={close}
            onRestart={() => setStep({ name: 'password', restarted: true })}
            onDone={(codes) => setStep({ name: 'codes', codes })}
          />
        ) : (
          <CodesStep codes={step.codes} onDone={close} />
        )}
      </DialogContent>
    </Dialog>
  )
}

const PASSWORD_ID = 'two-factor-setup-password'

function PasswordStep({
  restarted,
  onCancel,
  onDone,
}: {
  restarted: boolean
  onCancel: () => void
  onDone: (setup: TwoFactorSetup) => void
}) {
  const t = useTranslations('settings.twoFactor')
  const fieldMessage = useFieldMessage()
  const setup = useSetupTwoFactor()
  const form = useForm<SetupTwoFactorInput>({
    resolver: zodResolver(setupTwoFactorSchema),
    defaultValues: { currentPassword: '' },
  })
  const wrongPassword = errorCodeOf(setup.error) === 'invalid_credentials'

  const onSubmit = form.handleSubmit((input) =>
    setup.mutate(input, { onSuccess: onDone }),
  )

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      <StepHeader
        eyebrow={t('setup.eyebrow')}
        title={t('setup.title')}
        description={t('setup.passwordDescription')}
      />
      {restarted && !setup.error ? (
        <FormAlert>{t('setup.restart')}</FormAlert>
      ) : null}
      <TwoFactorErrorBanner
        error={setup.error}
        forbiddenMessage={t('alreadyOn')}
      />
      <Controller
        name="currentPassword"
        control={form.control}
        render={({ field, fieldState }) => {
          const error = wrongPassword
            ? t('invalidPassword')
            : fieldMessage(fieldState.error)
          return (
            <Field data-invalid={Boolean(error)}>
              <FieldLabel htmlFor={PASSWORD_ID}>
                {t('setup.passwordLabel')}
              </FieldLabel>
              <PasswordInput
                {...field}
                id={PASSWORD_ID}
                autoComplete="current-password"
                autoFocus
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${PASSWORD_ID}-error` : undefined}
              />
              <FieldError id={`${PASSWORD_ID}-error`}>{error}</FieldError>
            </Field>
          )
        }}
      />
      <StepActions
        onCancel={onCancel}
        submitLabel={t('setup.continue')}
        pendingLabel={t('setup.continuing')}
        pending={setup.isPending}
      />
    </form>
  )
}

const SCAN_CODE_ID = 'two-factor-setup-code'

function ScanStep({
  setup,
  onCancel,
  onRestart,
  onDone,
}: {
  setup: TwoFactorSetup
  onCancel: () => void
  onRestart: () => void
  onDone: (codes: string[]) => void
}) {
  const t = useTranslations('settings.twoFactor')
  const fieldMessage = useFieldMessage()
  const tCommon = useTranslations('common')
  const enable = useEnableTwoFactor()
  const form = useForm<TwoFactorCodeInput>({
    resolver: zodResolver(twoFactorCodeSchema),
    defaultValues: { code: '' },
  })
  const error =
    errorCodeOf(enable.error) === 'invalid_code'
      ? t('invalidCode')
      : fieldMessage(form.formState.errors.code)

  const onSubmit = form.handleSubmit((input) =>
    enable.mutate(input, {
      onSuccess: ({ recoveryCodes }) => onDone(recoveryCodes),
      // segredo pendente sumiu (ou já ligada): recomeça pela senha
      onError: (failure) => {
        if (errorCodeOf(failure) === 'forbidden') onRestart()
      },
    }),
  )

  const copyKey = async () => {
    if (await copyText(setup.secret)) toast.success(t('setup.keyCopied'))
    else toast.error(tCommon('copyFailed'))
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      <StepHeader
        eyebrow={t('setup.eyebrow')}
        title={t('setup.title')}
        description={t('setup.scan')}
      />
      <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <div className="shrink-0 rounded-md border border-border bg-white p-3">
          <QRCodeSVG
            value={setup.otpauthUri}
            title={t('setup.qrLabel')}
            size={160}
            level="M"
            bgColor="#FFFFFF"
            fgColor="#0D0B14"
          />
        </div>
        <div className="flex flex-col items-start gap-2">
          <code className="font-mono text-md font-bold tracking-[0.04em] break-all text-text">
            {formatSecret(setup.secret)}
          </code>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void copyKey()}
            className="font-semibold"
          >
            {t('setup.copyKey')}
          </Button>
        </div>
      </div>
      <TwoFactorErrorBanner
        error={enable.error}
        forbiddenMessage={t('setup.restart')}
      />
      <div className="flex flex-col gap-1.5">
        <p aria-hidden="true" className="text-sm font-semibold text-text">
          {t('codeLabel')}
        </p>
        <Controller
          control={form.control}
          name="code"
          render={({ field }) => (
            <CodeInput
              id={SCAN_CODE_ID}
              label={t('codeLabel')}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={error}
            />
          )}
        />
      </div>
      <StepActions
        onCancel={onCancel}
        submitLabel={t('setup.confirm')}
        pendingLabel={t('setup.confirming')}
        pending={enable.isPending}
      />
    </form>
  )
}

function CodesStep({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useTranslations('settings.twoFactor.codes')
  return (
    <RecoveryCodesView
      codes={codes}
      eyebrow={t('eyebrow')}
      title={t('title')}
      description={t('description')}
      onDone={() => {
        toast.success(t('enabledToast'))
        onDone()
      }}
    />
  )
}
