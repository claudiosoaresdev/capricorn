'use client'

import { useEffect } from 'react'

import { useSession } from '@/hooks/use-session'
import { useRouter } from '@/i18n/navigation'
import { safeNextPath } from '@/lib/auth/paths'

/**
 * Quem já tem sessão (o refresh do cookie httpOnly da API funcionou, ou o
 * login acabou de terminar) não fica nas telas de entrada: vai para o `next`
 * da URL (já validado) ou para o início — o mesmo destino dos formulários.
 */
export function RedirectIfSignedIn() {
  const session = useSession()
  const router = useRouter()
  const signedIn = Boolean(session.data)

  useEffect(() => {
    if (!signedIn) return
    const next = safeNextPath(
      new URLSearchParams(window.location.search).get('next'),
    )
    router.replace(next ?? '/')
  }, [signedIn, router])

  return null
}
