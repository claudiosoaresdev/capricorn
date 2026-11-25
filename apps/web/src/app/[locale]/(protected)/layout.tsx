import { redirect } from 'next/navigation'

import { pageLocale } from '@/i18n/page-locale'
import { loginPath } from '@/lib/session/paths'
import { getServerSession } from '@/lib/session/server-session'

/**
 * Área logada: além do proxy (que só olha o cookie), confere a sessão na API
 * (`GET /me`). Sem sessão válida → login com o motivo da API.
 */
export default async function ProtectedLayout({
  children,
  params,
}: LayoutProps<'/[locale]'>) {
  const locale = await pageLocale(params)
  const session = await getServerSession()

  if (session.status === 'unauthenticated') {
    redirect(loginPath(locale, { reason: session.reason }))
  }
  if (session.status === 'unavailable') {
    throw new Error('API indisponível ao conferir a sessão')
  }
  return children
}
