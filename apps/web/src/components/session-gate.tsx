'use client'

import { type ReactNode, useEffect } from 'react'
import { useTranslations } from 'next-intl'

import { SessionLoadError } from '@/components/session-load-error'
import { Spinner } from '@/components/ui/spinner'
import { useSession } from '@/hooks/use-session'
import { usePathname, useRouter } from '@/i18n/navigation'

/**
 * Guarda da área logada, no navegador: ao abrir, o `useSession` tenta o
 * refresh (cookie httpOnly da API) e busca o `/me`. Sem sessão → login com
 * `next` (esta página, com a query); API fora do ar → "Tentar de novo".
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const t = useTranslations('common.session')
  const session = useSession()
  const router = useRouter()
  const pathname = usePathname()
  const signedOut = session.isSuccess && session.data === null

  useEffect(() => {
    if (!signedOut) return
    const next = `${pathname}${window.location.search}`
    router.replace({
      pathname: '/sign-in',
      query: next === '/' ? {} : { next },
    })
  }, [signedOut, pathname, router])

  if (session.data) return children
  if (session.isError) {
    return (
      <main className="mx-auto flex max-w-md flex-col p-8">
        <SessionLoadError onRetry={() => void session.refetch()} />
      </main>
    )
  }
  return (
    <main
      aria-busy="true"
      className="flex min-h-svh items-center justify-center gap-2 text-sm text-text-muted"
    >
      <Spinner aria-hidden="true" />
      {t('loading')}
    </main>
  )
}
