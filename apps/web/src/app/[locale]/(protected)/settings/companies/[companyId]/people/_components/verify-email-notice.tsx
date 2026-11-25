'use client'

import { useTranslations } from 'next-intl'

import { MailWarningIcon } from 'lucide-react'
import { toast } from 'sonner'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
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
      {/* aviso, não erro: `status` no lugar do `alert` padrão do Alert */}
      <Alert
        role="status"
        className="border-transparent bg-warn-bg px-3.5 py-3 text-warn-text"
      >
        <MailWarningIcon aria-hidden="true" strokeWidth={1.6} />
        <AlertTitle>{t('title')}</AlertTitle>
        <AlertDescription className="text-warn-text">
          {t('description', { email })}{' '}
          <Button
            type="button"
            variant="link"
            size="xs"
            disabled={resend.isPending}
            onClick={() =>
              resend.mutate(undefined, {
                onSuccess: () => toast.success(t('sent', { email })),
              })
            }
            className="h-auto p-0 align-baseline text-sm font-semibold text-warn-text underline underline-offset-2 hover:no-underline"
          >
            {resend.isPending ? t('resending') : t('resend')}
          </Button>
        </AlertDescription>
      </Alert>
      {resend.isError ? <ApiErrorBanner error={resend.error} /> : null}
    </div>
  )
}
