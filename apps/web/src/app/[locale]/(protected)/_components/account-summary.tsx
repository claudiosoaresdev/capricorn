'use client'

import { useTranslations } from 'next-intl'

import { useSession } from '@/hooks/use-session'

/** Placeholder do início: cumprimenta pelo nome da conta (useSession). */
export function AccountSummary() {
  const t = useTranslations('dashboard')
  const session = useSession()

  return (
    <p className="text-lg text-text" aria-live="polite">
      {session.data
        ? t('greeting', { name: session.data.user.name })
        : session.isError
          ? t('loadError')
          : t('loading')}
    </p>
  )
}
