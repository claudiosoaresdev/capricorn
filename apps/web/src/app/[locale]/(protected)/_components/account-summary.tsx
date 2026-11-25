'use client'

import { useTranslations } from 'next-intl'

import { AuthButton } from '@/components/auth/auth-button'
import { Spinner } from '@/components/ui/spinner'
import { useLogout } from '@/hooks/use-logout'
import { useSession } from '@/hooks/use-session'
import { useRouter } from '@/i18n/navigation'

/** Placeholder do início: nome da conta (useSession) e "Sair". */
export function AccountSummary() {
  const t = useTranslations('dashboard')
  const router = useRouter()
  const session = useSession()
  const logout = useLogout()

  const signOut = () =>
    logout.mutate(undefined, { onSettled: () => router.replace('/login') })

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-lg text-text" aria-live="polite">
        {session.data
          ? t('greeting', { name: session.data.user.name })
          : session.isError
            ? t('loadError')
            : t('loading')}
      </p>
      <AuthButton
        tone="secondary"
        onClick={signOut}
        disabled={logout.isPending}
      >
        {logout.isPending ? (
          <>
            <Spinner aria-hidden="true" role="presentation" />
            {t('loggingOut')}
          </>
        ) : (
          t('logout')
        )}
      </AuthButton>
    </div>
  )
}
