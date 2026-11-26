'use client'

import { useTranslations } from 'next-intl'

import { Skeleton } from '@/components/ui/skeleton'
import { useSession } from '@/hooks/use-session'

/** Placeholder do início: cumprimenta pelo nome da conta (useSession). */
export function AccountSummary() {
  const t = useTranslations('dashboard')
  const session = useSession()

  return (
    <div aria-live="polite">
      {session.data ? (
        <p className="text-lg text-text">
          {t('greeting', { name: session.data.user.name })}
        </p>
      ) : session.isError ? (
        <p className="text-lg text-text">{t('loadError')}</p>
      ) : (
        // carregando: esqueleto como nas Configurações
        <div aria-busy="true">
          <span className="sr-only">{t('loading')}</span>
          <Skeleton className="h-6 w-48" />
        </div>
      )}
    </div>
  )
}
