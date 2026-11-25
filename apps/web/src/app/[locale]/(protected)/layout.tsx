import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { AppShell } from '@/components/app-shell/app-shell'
import { pageLocale } from '@/i18n/page-locale'
import {
  CURRENT_PATH_HEADER,
  loginPath,
  safeNextPath,
} from '@/lib/session/paths'
import { getServerSession } from '@/lib/session/server-session'

/**
 * Área logada: além do proxy (que só olha o cookie), confere a sessão na API
 * (`GET /me`). Sem sessão válida → login com o motivo da API e `next` (o
 * caminho atual que o proxy.ts grava em `x-capricorn-path`).
 */
export default async function ProtectedLayout({
  children,
  params,
}: LayoutProps<'/[locale]'>) {
  const locale = await pageLocale(params)
  const session = await getServerSession()

  if (session.status === 'unauthenticated') {
    const next = safeNextPath((await headers()).get(CURRENT_PATH_HEADER))
    redirect(loginPath(locale, { next, reason: session.reason }))
  }
  if (session.status === 'unavailable') {
    throw new Error('API indisponível ao conferir a sessão')
  }
  return <AppShell>{children}</AppShell>
}
