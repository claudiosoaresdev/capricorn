'use client'

import { useEffect } from 'react'

import { useQueryClient } from '@tanstack/react-query'

import { forgetSessionData } from '@/hooks/session-cache'
import { usePathname, useRouter } from '@/i18n/navigation'
import { setSessionEndedHandler } from '@/lib/api/client'
import { isPublicPath } from '@/lib/session/paths'

/**
 * Quando o BFF diz que a sessão acabou (401 + `x-session-ended`), esquece os
 * dados da conta e leva ao login com `next` (esta página, com a query) e o
 * motivo.
 */
export function SessionEndedListener() {
  const queryClient = useQueryClient()
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    setSessionEndedHandler((code) => {
      forgetSessionData(queryClient)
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
