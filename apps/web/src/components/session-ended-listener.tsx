'use client'

import { useEffect } from 'react'

import { useQueryClient } from '@tanstack/react-query'

import { forgetSessionData } from '@/hooks/session-cache'
import { forgetAccountState } from '@/hooks/use-logout'
import { usePathname, useRouter } from '@/i18n/navigation'
import { setSessionEndedHandler } from '@/lib/api/session-ended'
import { isPublicPath } from '@/lib/auth/paths'

/**
 * Quando a sessão acaba (renovação recusada pela API ou sessão revogada),
 * esquece o access e os dados da conta e leva ao login com `next` (esta
 * página, com a query) e o motivo.
 */
export function SessionEndedListener() {
  const queryClient = useQueryClient()
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    setSessionEndedHandler((code) => {
      forgetSessionData(queryClient)
      forgetAccountState()
      if (isPublicPath(pathname)) return
      router.replace({
        pathname: '/sign-in',
        // a query é lida na hora (useSearchParams exigiria Suspense na raiz)
        query: { next: `${pathname}${window.location.search}`, reason: code },
      })
    })
    return () => setSessionEndedHandler(null)
  }, [queryClient, router, pathname])

  return null
}
