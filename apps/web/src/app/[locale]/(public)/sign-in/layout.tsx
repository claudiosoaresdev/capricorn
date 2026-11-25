import { redirect } from 'next/navigation'

import { pageLocale } from '@/i18n/page-locale'
import { homePath } from '@/lib/session/paths'
import { getServerSession } from '@/lib/session/server-session'

/**
 * Quem já tem sessão válida (conferida na API, não só o cookie — evita laço
 * com o layout protegido) não vê o login: vai para o início.
 */
export default async function LoginLayout({
  children,
  params,
}: LayoutProps<'/[locale]/sign-in'>) {
  const locale = await pageLocale(params)
  const session = await getServerSession()
  if (session.status === 'authenticated') redirect(homePath(locale))
  return children
}
