'use client'

import { useTranslations } from 'next-intl'

import { MailWarningIcon } from 'lucide-react'
import { toast } from 'sonner'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { useResendVerification } from '@/hooks/use-resend-verification'

/**
 * Paper AUTH-08 · EMAIL_NOT_VERIFIED: "Confirme seu e-mail para convidar" /
 * "Mandamos o link para {email}. Reenviar".
 */
export function VerifyEmailNotice({ email }: { email: string }) {
  const t = useTranslations('company.people.verify')
  const resend = useResendVerification()

  return (
    <div className="flex flex-col gap-3">
      <div
        role="status"
        className="flex items-start gap-2.5 rounded-sm bg-warn-bg px-3.5 py-3"
      >
        <MailWarningIcon
          aria-hidden="true"
          strokeWidth={1.6}
          className="mt-px size-4 shrink-0 text-warn-text"
        />
        <div className="flex flex-col gap-0.5 text-sm text-warn-text">
          <p className="font-semibold">{t('title')}</p>
          <p>
            {t('description', { email })}{' '}
            <button
              type="button"
              disabled={resend.isPending}
              onClick={() =>
                resend.mutate(undefined, {
                  onSuccess: () => toast.success(t('sent', { email })),
                })
              }
              className="rounded-xs font-semibold underline underline-offset-2 outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60"
            >
              {resend.isPending ? t('resending') : t('resend')}
            </button>
          </p>
        </div>
      </div>
      {resend.isError ? <ApiErrorBanner error={resend.error} /> : null}
    </div>
  )
}
