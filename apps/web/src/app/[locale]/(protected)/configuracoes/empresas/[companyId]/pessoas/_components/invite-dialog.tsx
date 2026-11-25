'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { cn } from 'cn'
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
import { useCreateInvite } from '@/hooks/use-company-people'
import { errorCodeOf } from '@/lib/api/errors'
import type { InviteRole } from '@/lib/company/permissions'
import type { ValidationMessage } from '@/lib/validation/auth'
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
  const tAuth = useTranslations('auth')
  const invite = useCreateInvite(companyId)
  const form = useForm<InviteInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: {
      email: '',
      role: roles.includes('member') ? 'member' : roles[0],
    },
  })
  const emailError = form.formState.errors.email?.message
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

      <AuthField
        id={EMAIL_ID}
        label={t('invite.email')}
        error={
          emailError === 'alreadyMember'
            ? t('invite.alreadyMember')
            : emailError
              ? tAuth(`validation.${emailError as ValidationMessage}`)
              : undefined
        }
      >
        <input
          id={EMAIL_ID}
          type="email"
          inputMode="email"
          autoComplete="off"
          autoFocus
          placeholder={t('invite.emailPlaceholder')}
          className={authInputClass}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? `${EMAIL_ID}-error` : undefined}
          {...form.register('email')}
        />
      </AuthField>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold text-text">
          {t('invite.role')}
        </legend>
        <div className="flex flex-col gap-2">
          {roles.map((role) => (
            <label
              key={role}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-sm border border-border px-3 py-2.5 hover:border-border-hover',
                'has-[:checked]:border-primary has-[:checked]:bg-tint-selected has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus',
              )}
            >
              <input
                type="radio"
                value={role}
                className="mt-1 accent-[var(--color-primary)]"
                {...form.register('role')}
              />
              <span className="flex flex-col gap-0.5">
                <span className="text-base font-semibold text-text">
                  {t(`roles.${role}`)}
                </span>
                <span className="text-sm text-text-muted">
                  {t(`invite.roleHint.${role}`)}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <p className="text-sm text-text-muted">{t('invite.expires')}</p>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          className="h-10 font-semibold"
        >
          {t('invite.cancel')}
        </Button>
        <Button
          type="submit"
          disabled={invite.isPending}
          className="h-10 bg-primary font-semibold text-on-primary hover:bg-primary-hover"
        >
          {invite.isPending ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('invite.submitting')}
            </>
          ) : (
            t('invite.submit')
          )}
        </Button>
      </div>
    </form>
  )
}
