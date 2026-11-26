'use client'

import { useState } from 'react'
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
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Spinner } from '@/components/ui/spinner'
import { useCreateInvite } from '@/hooks/use-company-people'
import { useFieldMessage } from '@/hooks/use-field-message'
import { errorCodeOf } from '@/lib/api/errors'
import type { InviteRole } from '@/lib/company/permissions'
import { type InviteInput, inviteSchema } from '@/lib/validation/company'

import { VerifyEmailNotice } from './verify-email-notice'

type InviteDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  companyId: string
  companyName: string
  /** Papéis que quem convida pode dar (Dono nunca aparece). */
  roles: InviteRole[]
  /** E-mail de quem convida (aviso de e-mail não confirmado). */
  email: string
}

/**
 * Janela "Convidar pessoa" (Paper AUTH-08): e-mail e papel. Projetos ficam
 * de fora: a API ainda não lista projetos, então o convite vai sem eles.
 */
export function InviteDialog({
  open,
  onOpenChange,
  ...props
}: InviteDialogProps) {
  const t = useTranslations('company.invite')
  // formulário novo a cada abertura, mas montado durante a animação de fechar
  const [formKey, setFormKey] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setFormKey((key) => key + 1)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="gap-5 p-6 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold tracking-tight">
            {t('title')}
          </DialogTitle>
          <DialogDescription className="text-base text-text-muted">
            {t('description', { company: props.companyName })}
          </DialogDescription>
        </DialogHeader>
        <InviteForm
          key={formKey}
          {...props}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

const EMAIL_ID = 'invite-email'

function InviteForm({
  companyId,
  roles,
  email,
  onClose,
}: Omit<InviteDialogProps, 'open' | 'onOpenChange' | 'companyName'> & {
  onClose: () => void
}) {
  const t = useTranslations('company')
  const fieldMessage = useFieldMessage()
  const invite = useCreateInvite(companyId)
  const form = useForm<InviteInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: {
      email: '',
      role: roles.includes('member') ? 'member' : roles[0],
    },
  })
  const apiError = invite.isError ? errorCodeOf(invite.error) : null

  const onSubmit = form.handleSubmit((input) =>
    invite.mutate(input, {
      onSuccess: () => {
        toast.success(t('invite.sent', { email: input.email }))
        onClose()
      },
      onError: (error) => {
        if (errorCodeOf(error) === 'already_member') {
          form.setError('email', { type: 'api', message: 'alreadyMember' })
        }
      },
    }),
  )

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      {apiError === 'email_not_verified' ? (
        <VerifyEmailNotice email={email} />
      ) : invite.isError && apiError !== 'already_member' ? (
        <ApiErrorBanner error={invite.error} />
      ) : null}

      <Controller
        name="email"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor={EMAIL_ID}>{t('invite.email')}</FieldLabel>
            <Input
              {...field}
              id={EMAIL_ID}
              size="lg"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoFocus
              placeholder={t('invite.emailPlaceholder')}
              aria-invalid={fieldState.invalid || undefined}
              aria-describedby={
                fieldState.invalid ? `${EMAIL_ID}-error` : undefined
              }
            />
            <FieldError id={`${EMAIL_ID}-error`}>
              {fieldState.error?.type === 'api'
                ? t('invite.alreadyMember')
                : fieldMessage(fieldState.error)}
            </FieldError>
          </Field>
        )}
      />

      <Controller
        name="role"
        control={form.control}
        render={({ field }) => (
          <FieldSet className="gap-1.5">
            <FieldLegend
              variant="label"
              className="mb-1.5 font-semibold text-text"
            >
              {t('invite.role')}
            </FieldLegend>
            <RadioGroup
              name={field.name}
              value={field.value}
              onValueChange={field.onChange}
              className="gap-2"
            >
              {roles.map((role) => {
                const id = `invite-role-${role}`
                return (
                  <FieldLabel
                    key={role}
                    htmlFor={id}
                    className="cursor-pointer border-border font-normal hover:border-border-hover has-data-checked:border-primary has-data-checked:bg-tint-selected"
                  >
                    <Field
                      orientation="horizontal"
                      className="items-start gap-3"
                    >
                      <RadioGroupItem value={role} id={id} className="mt-1" />
                      <FieldContent>
                        <FieldTitle className="text-base font-semibold text-text">
                          {t(`roles.${role}`)}
                        </FieldTitle>
                        <FieldDescription className="text-sm text-text-muted">
                          {t(`invite.roleHint.${role}`)}
                        </FieldDescription>
                      </FieldContent>
                    </Field>
                  </FieldLabel>
                )
              })}
            </RadioGroup>
          </FieldSet>
        )}
      />

      <p className="text-sm text-text-muted">{t('invite.expires')}</p>

      <DialogFooter className="mx-0 mb-0 rounded-none border-t-0 bg-transparent p-0">
        <Button type="button" variant="outline" size="xl" onClick={onClose}>
          {t('invite.cancel')}
        </Button>
        <Button type="submit" size="xl" disabled={invite.isPending}>
          {invite.isPending ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('invite.submitting')}
            </>
          ) : (
            t('invite.submit')
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}
